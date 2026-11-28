# 🧱 Parede Maluca

As paredes estão vindo e só uma rede neural sabe se o seu corpo vai passar!

Roda **100% offline** no navegador. Não precisa de Colab, de internet nem de instalar bibliotecas, só do Python que você já tem.

## Equipe e documentação
Projeto da disciplina de Redes Neurais (trilha **Redes Neurais**).

- **Andrey Vieira de Oliveira**: rede neural e dados (MLP, treino, dataset, avaliação, documentação)
- **Guilherme Marques Lima**: jogo, interface e testes (jogo, efeitos, servidor offline, estande)

Documento de entrega e diagrama de arquitetura na pasta [`docs/`](docs/):
[PDF](docs/Parede_Maluca_Documento_de_Entrega.pdf) · [Word](docs/Parede_Maluca_Documento_de_Entrega.docx) · [diagrama](docs/diagrama-arquitetura.png)

## Como rodar
1. Extraia o zip, por exemplo em `Documentos\parede-maluca`.
2. Dois cliques em **`JOGAR_windows.bat`**. O navegador abre sozinho em `http://localhost:8000`.
3. Use **Chrome ou Edge** e permita a câmera. Não feche a janela preta, é ela que mantém o jogo rodando.

## A rede já vem treinada (com dados sintéticos)
A pasta `modelo/` já traz uma rede treinada, então o jogo funciona logo na primeira vez.
Ela foi treinada com **dados sintéticos**: "pessoas virtuais" geradas pelo computador a partir dos moldes das poses,
com ombros, braços e pernas de tamanhos diferentes, corpo inclinado ou de lado e tremidinhas
(veja `ferramentas/gerar_dados_sinteticos.mjs`). No Laboratório elas aparecem como 🧪 sintéticas.

Gente de verdade, na frente de uma webcam de verdade, é bem mais variada que isso. Então **para o evento,
grave também poses reais** (passo a passo abaixo) e treine de novo: a rede aprende com as duas coisas juntas.
Se quiser ficar só com as gravações reais, use o botão **🧪 Apagar sintéticas** no Laboratório e treine de novo.
Para o banner, prefira os números de um treino que tenha gravações reais.

## Treinar com gravações reais (≈ 15 min)
Você ensina as poses para a rede no **Laboratório** (tecla `L`):

1. Afaste-se da câmera até o **corpo inteiro** aparecer, com pés e cabeça (uns 2,5 m).
2. Para cada pose, clique em **● Gravar**: são 3 s de contagem e depois 4 s gravando (~80 amostras).
   Durante a gravação **mexa-se um pouquinho mantendo a pose**: incline, vire um pouco, dobre levemente.
3. Grave **pelo menos 3 vezes cada pose**, de preferência com **pessoas diferentes** (você, sua dupla, um amigo),
   roupas diferentes e lugares diferentes da sala. **Isso é o que faz a rede funcionar com os visitantes.**
4. A pose **🧍 Parado** é a classe "nenhuma pose": grave você parado, andando, coçando a cabeça, de lado...
5. Clique em **🧠 Treinar a rede**. Leva menos de 1 minuto. Veja os gráficos e a matriz de confusão.
6. Se uma pose confunde com outra (na matriz aparecem números rosa fora da diagonal), grave mais dela e treine de novo.

A rede e os dados ficam salvos no navegador. Mesmo assim, **faça backup**: clique em **💾 Exportar modelo + dados**,
e coloque os 4 arquivos baixados (`parede-maluca.json`, `parede-maluca.weights.bin`, `parede-maluca-dados.json`,
`parede-maluca-info.json`) na pasta **`modelo/`**. Se o navegador perder tudo, o jogo carrega dessa pasta.

> **Dica de ouro:** no dia do evento, chegue cedo, grave mais umas 2 sessões de cada pose **no local do estande**
> (com a luz e o fundo de lá) e treine de novo. Leva 5 minutos e aumenta muito a precisão.

## Poses (13 classes)
🧍 Parado · 🙌 Vitória · ✈️ Avião · 💪 Fortão · 😱 Socorro! · 🩰 Bailarina · 🫡 Dab · ⭐ Estrela ·
𓀀 Egípcio · 🏹 Arqueiro · 🦸 Super-herói · 🦩 Flamingo · 🤼 Sumô

> **Atualizou o jogo e apareceram poses novas?** A rede antiga é descartada sozinha (ela tinha menos saídas).
> As poses antigas continuam gravadas: no Laboratório, grave só as que estão marcadas em rosa ("falta gravar")
> e clique em Treinar. 🦩 Flamingo e 🤼 Sumô dependem das pernas: grave com o **corpo inteiro** na tela.

## Jogando
- Faça a pose **🙌 Vitória** por 1 segundo (ou aperte `Enter`) para começar. Quem reconhece a pose é a rede neural.
- A parede vem chegando: encaixe o corpo no buraco antes do impacto. O esqueleto fica **verde** quando a rede aceita.
- No canto inferior esquerdo aparece a **PRÓXIMA** pose, para ir se preparando.
- Passou: a parede explode em tijolos, a plateia aplaude e você ganha +100 pontos × combo (até ×5). Com 90% ou mais de certeza da rede, é **PERFEITO** (+50).
- Bateu: perde 1 ❤️. Com 3 batidas, fim de jogo.
- Digite o nome para entrar no placar. O TOP 3 aparece na tela inicial.
- A cada parede ela fica 6% mais rápida e a pausa entre paredes encurta. A cada 5 paredes: **⚡ NÍVEL UP!**
  Começa em 4 s e vai até 1 s (na parede 24): uma hora todo mundo bate.
  Os números (`durInicial`, `fator`, `durMinima`) ficam no `CFG`, no começo de `js/app.js`, junto com `volume`, o volume geral dos sons.

A cada nível a parede muda de cor e uma faixa "⚡ NÍVEL N ⚡" atravessa a tela com confete.

**Teclas:** `Enter` começar · `J` jogar · `L` laboratório · `P` placar · `H` como funciona · `F` tela cheia · `Esc` voltar

## Montagem do estande
- O ideal é ligar o notebook numa **TV ou monitor virado para o jogador**, com a webcam em cima dela, na altura do peito.
- Deixe **~2,5 m livres** na frente e marque no chão com fita onde o jogador fica.
- Luz **de frente** para o jogador. Contraluz (janela atrás) atrapalha bastante.
- Fundo sem outras pessoas atrás ajuda: a rede segue uma pessoa só.

## Para o banner (prints)
Tudo fica no Laboratório e em "Como funciona" (tecla `H`):
- gráficos de **perda** e **acurácia** (treino × validação)
- **matriz de confusão**
- números: amostras, parâmetros, acurácia de validação

## Arquitetura
```
Webcam → MediaPipe Pose (33 pontos, pré-treinado) → 13 articulações normalizadas (26 números)
       → MLP nossa: Dense 64 ReLU → Dropout 0.2 → Dense 32 ReLU → Dense 13 Softmax
       → juíza: média das últimas 0,4 s ≥ 60% na pose da parede = passou
```
Treino: Adam (lr 0,001), entropia cruzada categórica, lotes de 32, aumento de dados (espelho + escala + ruído).
Validação separada **por sessão de gravação**, para quadros quase idênticos não inflarem a acurácia.

Bibliotecas incluídas em `lib/` (offline): TensorFlow.js 4.22, MediaPipe Tasks Vision (Pose Landmarker lite).
