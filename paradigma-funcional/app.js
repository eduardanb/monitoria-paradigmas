// O código é compilado com GHC pelo serviço gratuito Wandbox (wandbox.org),
// só quando alguém clica em "Rodar".
const API = 'https://wandbox.org/api/compile.json';

// Se o programa não tem main, mostra o valor da expressão, como no GHCi.
// O servidor não usa UTF-8 por padrão, então o main real configura os acentos antes.
function montar(programa, expressao) {
  const temMain = /^main\s*(::|=)/m.test(programa);
  const corpo = temMain
    ? programa.replace(/^main(?=\s*(::|=))/gm, 'programaMain')
    : programa + '\n\nprogramaMain :: IO ()\nprogramaMain = print (' + expressao + ')';
  return 'import qualified System.IO as Web\n' + corpo +
    '\n\nmain :: IO ()\nmain = Web.hSetEncoding Web.stdout Web.utf8 >> Web.hSetEncoding Web.stdin Web.utf8 >> programaMain\n';
}

// Desfaz o import extra nos números de linha e mostra acentos em vez de códigos como \225.
function arrumar(texto) {
  return texto
    .replace(/prog\.hs:(\d+):/g, (_, n) => 'prog.hs:' + (n - 1) + ':')
    .replace(/^(\s*)(\d+)(?= \|)/gm, (_, e, n) => e + (n - 1))
    .replace(/\\(1[6-9]\d|2[0-5]\d)/g, (_, n) => String.fromCharCode(n));
}

// O serviço é compartilhado: se estiver ocupado, espera um pouco e tenta de novo.
async function rodar(programa, expressao, entrada = '') {
  const corpo = JSON.stringify({ compiler: 'ghc-9.10.1', code: montar(programa, expressao), stdin: entrada });
  for (let tentativa = 1; ; tentativa++) {
    const resposta = await fetch(API, { method: 'POST', body: corpo, signal: AbortSignal.timeout(60000) });
    const r = resposta.ok ? await resposta.json() : null;
    const ocupado = r ? /OCI runtime error/.test((r.program_error || '') + (r.compiler_error || '')) : resposta.status === 429 || resposta.status >= 500;
    if (ocupado) {
      if (tentativa === 4) throw new Error('servidor ocupado, espere um minuto');
      await new Promise(ok => setTimeout(ok, tentativa * 4000));
      continue;
    }
    if (!r) throw new Error('o servidor respondeu ' + resposta.status);
    if (r.status !== '0') {
      return arrumar((r.program_output || '') + (r.compiler_error || r.program_error || r.signal || 'erro desconhecido'));
    }
    return arrumar(r.program_output || '(sem saída)');
  }
}

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

// Transforma cada <pre data-q="..."> em um exemplo editável e executável.
document.querySelectorAll('pre[data-q]').forEach((pre, n) => {
  const consultas = pre.dataset.q.split('||');
  const temMain = /^main\s*(::|=)/m.test(pre.textContent);
  const caixa = el('div', 'ex');
  pre.before(caixa);
  pre.contentEditable = 'plaintext-only';
  pre.spellcheck = false;
  pre.setAttribute('aria-label', 'Programa Haskell editável');

  const cabeca = el('header');
  const copiar = el('button', 'btn pequeno', 'Copiar');
  copiar.type = 'button';
  copiar.onclick = async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      copiar.textContent = 'Copiado!';
    } catch {
      copiar.textContent = 'Use Ctrl+C';
    }
    setTimeout(() => (copiar.textContent = 'Copiar'), 1800);
  };
  cabeca.append(el('span', '', `exemplo${n + 1}.hs`), copiar);

  const console_ = el('div', 'console');
  const form = el('form', 'linha');
  const campo = el('input');
  campo.value = consultas[0];
  campo.setAttribute('aria-label', 'Expressão Haskell');
  campo.spellcheck = false;
  const botao = el('button', 'btn escuro', 'Rodar');
  if (temMain) form.append(botao);
  else form.append(el('span', '', 'ghci>'), campo, botao);
  const saida = el('pre', 'saida');
  saida.setAttribute('aria-live', 'polite');

  let teclado = null;
  if ('in' in pre.dataset) {
    teclado = el('textarea', 'entrada');
    teclado.value = pre.dataset.in.replaceAll('|', '\n');
    teclado.rows = 2;
    teclado.setAttribute('aria-label', 'O que o programa vai ler do teclado');
  }

  form.onsubmit = async ev => {
    ev.preventDefault();
    botao.disabled = true;
    saida.textContent = 'Compilando… pode levar alguns segundos.';
    try {
      saida.textContent = await rodar(pre.textContent, campo.value, teclado?.value);
    } catch (e) {
      saida.textContent = 'Não consegui rodar agora (' + e.message + '). Copie o código e teste em play.haskell.org';
    }
    botao.disabled = false;
  };

  console_.append(form);
  if (teclado) console_.append(teclado);
  if (consultas.length > 1) {
    const chips = el('div', 'chips');
    consultas.forEach(c => {
      const b = el('button', 'chip', c);
      b.type = 'button';
      b.onclick = () => { if (botao.disabled) return; campo.value = c; form.requestSubmit(); };
      chips.append(b);
    });
    console_.append(chips);
  }
  console_.append(saida);
  caixa.append(cabeca, pre, console_);
});

// Quiz: [pergunta, opções, índice da certa, explicação]
const QUIZ = [
  ['Quem inspirou o nome Haskell?', ['Alan Turing', 'Haskell Brooks Curry', 'John McCarthy'], 1, 'Curry foi o lógico cuja obra inspirou o nome da linguagem.'],
  ['Qual é o compilador de referência?', ['GCC', 'Clang', 'GHC'], 2, 'GHC, o Glasgow Haskell Compiler.'],
  ['Como Haskell faz repetição?', ['Recursão', 'for', 'while'], 0, 'Não há for nem while.'],
  ['Em Haskell, os valores são:', ['Mutáveis', 'Aleatórios', 'Imutáveis'], 2, 'Não mudam depois de definidos.'],
  ['Qual tipo representa texto?', ['Str', 'String', 'Words'], 1, 'String é sinônimo de [Char].'],
  ['O que significa ser pura?', ['Mesma entrada, mesma saída', 'Não usa tipos', 'Não tem funções'], 0, 'E sem efeitos colaterais.'],
  ['O que faz take 5 [1..]?', ['Trava o computador', 'Erro de tipo', 'Devolve [1,2,3,4,5]'], 2, 'Com avaliação preguiçosa, só cinco elementos são calculados.'],
  ['Qual expressão devolve [2,4,6]?', ['filter even [1,2,3]', 'map (*2) [1,2,3]', 'foldr (+) 0 [1,2,3]'], 1, 'map transforma cada elemento.'],
  ['O que acontece com um if sem else?', ['Devolve ()', 'Devolve Nothing', 'Erro: o else é obrigatório'], 2, 'if é uma expressão e precisa sempre devolver um valor.'],
  ['Qual tipo representa um valor opcional?', ['Maybe', 'Null', 'Option'], 0, 'Just valor ou Nothing.'],
  ['O que significa a restrição Num a?', ['Só funciona com Int', 'O tipo a precisa ser numérico', 'a é sempre uma lista'], 1, 'Vale para Int, Integer, Double e outros.'],
  ['Quanto é foldr (+) 0 [1,2,3,4]?', ['24', '[1,2,3,4]', '10'], 2, '1 + (2 + (3 + (4 + 0))).'],
  ['Por que length xs / 2 dá erro de tipo?', ['xs é uma lista', '/ não existe', 'length devolve Int e / exige um fracionário'], 2, 'Use fromIntegral (length xs) / 2.'],
  ['O que é (+3)?', ['Aplicação parcial de (+)', 'Um número', 'Um erro de sintaxe'], 0, 'É a soma com um argumento já preenchido.'],
  ['Em soma (x:xs), o que é xs?', ['O tamanho da lista', 'A cauda: o resto da lista', 'O primeiro elemento'], 1, 'x é a cabeça e xs é a cauda.'],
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
