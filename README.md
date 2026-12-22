# ChipForge

Jogo 2D (visual 8-bit) para desenhar e programar circuitos digitais numa "cutting mat". O MCU programável pode ter palavra de 8, 16 ou 32 bits.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build
```

## Estrutura
- `src/engine/` — motor puro (sem React): peças, simulador lógico (redes por union-find), interpretador BitScript, missões e testador.
  - `router.ts` — roteador A* ortogonal (desvia de peças, penaliza curvas/cruzamentos, fios da mesma rede compartilham trilho, pontos de solda).
  - `route.ts` — geometria ortogonal e remodelagem manual de trechos; `connect.ts` — clique único, encaixe ao soltar.
- `src/board/` — losa SVG: mat com régua/grade, peças, fios, pan/zoom.
- `src/panels/` — caixa de ferramentas, inspetor/editor de código, missões, guia de estilo.
- `src/design/` — design system 8-bit: `tokens.css` (variáveis), `ui.css` (componentes), `ui.tsx` (Button, Panel, Badge, Stars, Dialog, mascote Bitto).
- `src/store.ts` — estado em memória (reducer com desfazer/refazer).

## BitScript (MCU)
Roda inteiro uma vez por tick. Variáveis `IN`, `INn`, `OUT`, `OUTn`, `R0..R7`, `TICK`.
```
IF TICK % 4 == 0 THEN R0 = R0 + 1
OUT = R0
```

## Fios
- Clique num pino: liga ao pino compatível mais próximo · arraste pino→pino: ligação manual · arraste pino→fio: junção em T.
- Soltar uma peça com pinos encostados conecta sozinho.
- Rotas automáticas (A*) se refazem ao mover peças; arrastar um trecho torna a rota manual; duplo clique / ⚡ Otimizar fios voltam ao automático.
- Uma entrada aceita só um driver; curto-circuito (saídas brigando) fica vermelho e reprova a fase.
