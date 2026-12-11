// SWI-Prolog compilado para WebAssembly; só é baixado quando alguém clica em "Rodar".
const SWIPL_URL = 'https://cdn.jsdelivr.net/npm/swipl-wasm@8.3.1/dist/swipl/swipl-bundle.js';

// Roda a consulta e devolve o texto das respostas (no máximo 10).
const RUNNER = `
pg_run(Texto, Resposta) :-
    catch(pg_exec(Texto, S), E, (message_to_codes(E, S))),
    atom_string(Resposta, S).

pg_exec(Texto, S) :-
    term_string(Meta, Texto, [variable_names(Vs)]),
    with_output_to(string(Escrito),
        findnsols(11, B-Det, pg_solve(Meta, Vs, B, Det), Sols0)), !,
    pg_format(Sols0, Linhas),
    string_concat(Escrito, Linhas, S).

pg_solve(Meta, Vs, B, Det) :-
    call_cleanup(call_with_inference_limit(user:Meta, 3000000, R), Det = true),
    ( R == inference_limit_exceeded -> throw(pg_limite) ; true ),
    pg_bindings(Vs, B).

pg_bindings(Vs, S) :-
    findall(P,
        ( member(N=V, Vs), nonvar(V), \\+ sub_atom(N, 0, 1, _, '_'),
          format(string(P), "~w = ~W", [N, V, [quoted(true), portray(true), max_depth(30)]]) ),
        Ps),
    ( Ps == [] -> S = "true" ; atomics_to_string(Ps, ",\\n", S) ).

pg_format([], "false.") :- !.
pg_format(Sols, S) :-
    length(Sols, N),
    ( N > 10 -> length(Primeiras, 10), append(Primeiras, _, Sols), Fim = " ;\\n... (há mais respostas)"
    ; Primeiras = Sols, Fim = "." ),
    findall(B, member(B-_, Primeiras), Bs),
    atomics_to_string(Bs, " ;\\n", T),
    string_concat(T, Fim, S).

message_to_codes(pg_limite, "Parei: muitas inferências. Provável laço infinito.") :- !.
message_to_codes(error(syntax_error(M), _), S) :- !,
    format(string(S), "Erro de sintaxe: ~w", [M]).
message_to_codes(error(existence_error(procedure, PI), _), S) :- !,
    format(string(S), "Erro: o predicado ~w não existe.", [PI]).
message_to_codes(error(instantiation_error, _), "Erro: alguma variável ainda não tem valor (instantiation error).") :- !.
message_to_codes(error(resource_error(_), _), "Erro: memória esgotada. Provável recursão sem fim.") :- !.
message_to_codes(error(F, _), S) :- !, format(string(S), "Erro: ~w", [F]).
message_to_codes(E, S) :- format(string(S), "Exceção: ~q", [E]).
`;

let motor = null;
let avisos = [];

function carregar() {
  if (motor) return motor;
  motor = new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = SWIPL_URL;
    s.onload = ok;
    s.onerror = () => falha(new Error('sem conexão com o servidor do Prolog'));
    document.head.appendChild(s);
  }).then(async () => {
    const swipl = await SWIPL({
      arguments: ['-q'],
      print: t => avisos.push(t),
      printErr: t => avisos.push(t),
    });
    swipl.FS.writeFile('/runner.pl', RUNNER);
    swipl.prolog.query("consult('/runner.pl')").once();
    return swipl;
  });
  motor.catch(() => { motor = null; });
  return motor;
}

async function rodar(programa, consulta) {
  const swipl = await carregar();
  avisos = [];
  swipl.FS.writeFile('/exemplo.pl', programa);
  swipl.prolog.query("consult('/exemplo.pl')").once();
  const q = consulta.trim().replace(/^\?-/, '').replace(/\.\s*$/, '');
  const r = swipl.prolog.query('pg_run(Q, R)', { Q: q }).once();
  const alertas = avisos.join('\n').trim();
  return (alertas ? alertas + '\n' : '') + r.R;
}

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

// Transforma cada <pre data-q="..."> em um exemplo editável e executável.
document.querySelectorAll('pre[data-q]').forEach(pre => {
  const consultas = pre.dataset.q.split('||');
  const caixa = el('div', 'ex');
  pre.before(caixa);
  pre.contentEditable = 'plaintext-only';
  pre.spellcheck = false;
  pre.setAttribute('aria-label', 'Programa Prolog editável');

  const barra = el('div', 'barra');
  const copiar = el('button', 'pill mini', 'Copiar código');
  copiar.type = 'button';
  copiar.onclick = async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      copiar.textContent = 'Copiado!';
    } catch {
      copiar.textContent = 'Selecione e use Ctrl+C';
    }
    setTimeout(() => (copiar.textContent = 'Copiar código'), 1800);
  };
  barra.append(copiar);

  const console_ = el('div', 'console');
  const form = el('form', 'linha');
  const campo = el('input');
  campo.value = consultas[0];
  campo.setAttribute('aria-label', 'Consulta Prolog');
  campo.spellcheck = false;
  const botao = el('button', 'pill mini cheio', 'Rodar');
  form.append(el('span', '', '?-'), campo, botao);
  const saida = el('pre', 'saida');
  saida.setAttribute('aria-live', 'polite');

  form.onsubmit = async ev => {
    ev.preventDefault();
    botao.disabled = true;
    saida.textContent = 'Carregando o Prolog…';
    try {
      saida.textContent = await rodar(pre.textContent, campo.value);
    } catch (e) {
      saida.textContent = 'Não consegui rodar aqui (' + e.message + '). Copie o código e teste em swish.swi-prolog.org';
    }
    botao.disabled = false;
  };

  console_.append(form);
  if (consultas.length > 1) {
    const chips = el('div', 'chips');
    consultas.forEach(c => {
      const b = el('button', 'chip', c);
      b.type = 'button';
      b.onclick = () => { campo.value = c; form.requestSubmit(); };
      chips.append(b);
    });
    console_.append(chips);
  }
  console_.append(saida);
  caixa.append(pre, barra, console_);
});

// Quiz: [pergunta, opções, índice da certa, explicação]
const QUIZ = [
  ['O que significa o nome Prolog?', ['PROgrammation en LOGique', 'Processor of Logic', 'Program Log'], 0, 'É o nome em francês: programação em lógica.'],
  ['Qual símbolo significa "se" em uma regra?', ['=>', ':-', '?-'], 1, 'cabeça :- corpo. Já o ?- indica uma consulta.'],
  ['Qual destes é uma variável?', ['maria', "'Maria'", 'Maria'], 2, 'Variáveis começam com maiúscula ou _. Entre aspas simples vira átomo.'],
  ['O que X = 2 + 3 devolve?', ['X = 5', 'X = 2+3', 'false'], 1, '= só unifica. Quem calcula é o is.'],
  ['O que o backtracking faz?', ['Volta ao último ponto de escolha e tenta outra opção', 'Apaga a base de fatos', 'Ordena as cláusulas'], 0, 'É a busca automática de alternativas.'],
  ['Qual é o resultado de [a,b,c] = [H|T]?', ['H = c, T = [a,b]', 'H = a, T = [b,c]', 'H = [a], T = [b,c]'], 1, 'H é o primeiro elemento; T é a lista com o resto.'],
  ['O que significa \\+ Meta?', ['Meta é falsa no mundo real', 'Não foi possível provar Meta', 'Soma 1 à Meta'], 1, 'Negação por falha, sob a hipótese do mundo fechado.'],
  ['Qual coleta ordena e remove repetidos?', ['findall/3', 'bagof/3', 'setof/3'], 2, 'setof ordena e tira duplicatas; findall mantém tudo.'],
  ['Por que ancestral(X,Y) :- ancestral(X,Z), pai(Z,Y). como primeira cláusula é um problema?', ['Recursão à esquerda: chama a si mesma sem avançar', 'Falta um cut', 'Variáveis demais'], 0, 'Ponha o caso base primeiro e a chamada recursiva depois de uma meta que avança.'],
  ['Para que serve o cut (!)?', ['Reiniciar a consulta', 'Descartar pontos de escolha', 'Imprimir um valor'], 1, 'Ele poda a busca: não volta atrás das escolhas feitas antes dele naquela cláusula.'],
];

const alvo = document.getElementById('quiz-lista');
const placar = document.getElementById('placar');
let respondidas = 0, certas = 0;
QUIZ.forEach(([pergunta, opcoes, certa, porque], i) => {
  const bloco = el('div', 'quiz');
  bloco.append(el('p', '', `${i + 1}. ${pergunta}`));
  const nota = el('small');
  const botoes = opcoes.map((texto, j) => {
    const b = el('button', '', texto);
    b.type = 'button';
    b.onclick = () => {
      if (nota.textContent) return;
      respondidas++;
      if (j === certa) certas++; else b.classList.add('errada');
      botoes[certa].classList.add('certa');
      nota.textContent = (j === certa ? 'Isso! ' : 'Quase. ') + porque;
      placar.textContent = `${certas} de ${respondidas} certas`;
    };
    return b;
  });
  bloco.append(...botoes, nota);
  alvo.append(bloco);
});

// Marca no índice a seção que está na tela.
const links = [...document.querySelectorAll('.indice a')];
const observador = new IntersectionObserver(entradas => {
  entradas.filter(e => e.isIntersecting).forEach(e => {
    links.forEach(a => a.classList.toggle('ativo', a.hash === '#' + e.target.id));
  });
}, { rootMargin: '-10% 0px -75% 0px' });
document.querySelectorAll('main section').forEach(s => observador.observe(s));
