# Chuva no Recife

Painel de previsão de chuva e maré para o Recife e outras cinco cidades da Região Metropolitana, com um aviso quando **chuva forte coincide com maré alta**. Com a maré alta, a água da chuva escoa mais devagar e as áreas baixas da cidade alagam com mais facilidade. O painel junta as duas informações, que normalmente ficam em sites diferentes.

**Ver o painel funcionando:** https://mlcordeiro.github.io/painel-pluviometrico-rmr/

![Painel com dados de exemplo](docs/painel.png)

*A captura usa os dados de exemplo do próprio painel (aviso amarelo no topo), não a previsão real.*

## O que o painel mostra

- **Hoje:** a chuva prevista em um pluviômetro desenhado em SVG, com a faixa (fraca, moderada, forte, muito forte), a chance de chuva, a previsão de amanhã e os horários de maré alta
- **Aviso de atenção:** horas com 5 mm de chuva ou mais até 2 horas de uma maré alta, agrupadas em períodos ("amanhã, das 14h às 16h")
- **Próximas 48 horas:** chuva por hora e altura do mar em dois gráficos alinhados pelo mesmo eixo de tempo, com os períodos de atenção marcados nos dois
- **Próximos 7 dias e últimos 30 dias:** chuva por dia, com total, dias com chuva e maior chuva do período
- **Este ano, mês a mês:** a chuva de cada mês comparada à média dos 10 anos anteriores
- **Cada dia do ano:** um calendário com um quadrado por dia, colorido pela faixa de chuva. Dá para percorrer com mouse, toque ou setas do teclado
- **Recordes:** os 10 dias mais chuvosos dos últimos 10 anos, o mês mais chuvoso de cada ano e onde a maior chuva deste ano fica nesse ranking
- **Escolha da cidade:** Recife, Olinda, Jaboatão dos Guararapes, Paulista, Camaragibe e Cabo de Santo Agostinho. A cidade fica no endereço (`?cidade=olinda`), então o link pode ser compartilhado já na cidade certa

![Calendário de chuva do ano](docs/calendario.png)

![Recordes de chuva](docs/recordes.png)

Todo gráfico tem uma versão em tabela ("Ver como tabela"), para leitores de tela e para quem prefere os números.

## Decisões de projeto

- **Dois gráficos em vez de um com dois eixos.** Chuva (mm) e maré (m) têm escalas diferentes. Um gráfico com dois eixos Y faria parecer que as curvas se relacionam pela posição, o que depende só da escala escolhida. Os dois gráficos ficam empilhados, com a mesma largura de eixo, para as horas baterem.
- **Funciona sem internet.** Cada resposta da API fica guardada no navegador (30 minutos para a previsão, 12 horas para o histórico). Sem conexão, o painel mostra os últimos dados com a hora em que foram buscados.
- **Cada parte falha sozinha.** Se a API de maré cair, a chuva continua aparecendo e o painel avisa que não consegue verificar a maré. Se o histórico falhar, só o gráfico do ano some.
- **Histórico sem buraco.** O arquivo histórico da Open-Meteo chega com cerca de 5 dias de atraso. O painel completa os dias que faltam com os dias passados da previsão.
- **Média honesta.** Um mês só entra na média se tiver todos os dias com dado. O mês atual aparece mais claro e marcado como "até ontem".
- **Uma busca, três visões.** O gráfico do ano, o calendário e os recordes usam o mesmo histórico, buscado uma vez e guardado por 12 horas.
- **Ranking honesto.** As barras dos recordes ficam num trilho de largura fixa, separado do valor, para o comprimento ser proporcional à chuva em qualquer tela.
- **Cores testadas.** As cores dos gráficos passaram por um validador de contraste e de daltonismo, nos modos claro e escuro. A escala do calendário usa um só tom de azul; no modo escuro ela se inverte (mais chuva, mais claro) para o contraste crescer com o valor. O modo escuro segue a preferência do sistema.
- **Nada de HTML vindo de fora.** Textos da API entram na página com `textContent`.

## Tecnologias

| Parte | Escolha |
|---|---|
| Página | HTML, CSS e JavaScript (módulos ES), sem framework e sem etapa de build |
| Gráficos | Chart.js 4, com plugins próprios para os períodos de atenção, as linhas das faixas e a linha que acompanha o ponteiro |
| Dados | APIs gratuitas da Open-Meteo: previsão, maré (`sea_level_height_msl`) e histórico |
| Testes | `node:test`, sem dependências |
| Fonte | Atkinson Hyperlegible Next, criada para leitura fácil (hospedada no projeto) |

## Estrutura

```
index.html
css/estilo.css
js/dados.js      regras puras: cidades, faixas, marés altas, períodos de atenção, médias, calendário e recordes (testadas)
js/api.js        busca na Open-Meteo, com cache e tempo limite
js/graficos.js   gráficos e tabelas
js/exemplo.js    dados de exemplo para demonstração e testes
js/app.js        junta tudo e desenha a página
test/            testes das regras
```

## Como rodar

Os módulos JavaScript não funcionam abrindo o arquivo direto (`file://`). Use um servidor local:

```
npm start
```

Depois abra http://localhost:8080. O comando usa o Python, que já vem no Linux e no macOS. Também funciona com a extensão Live Server do VS Code.

Para ver com dados de exemplo, sem internet: http://localhost:8080/?exemplo

Para abrir direto em outra cidade: http://localhost:8080/?cidade=olinda

## Testes

```
npm test
```

Os testes cobrem as regras do painel: faixas de chuva, "agora" no fuso do Recife (inclusive perto da meia-noite), marés altas e baixas com horas sem dado, períodos de atenção (inclusive atravessando a meia-noite), junção do histórico com a previsão, média só com meses completos, posição de cada dia no calendário, ranking de recordes e cidade inválida no endereço.

## Publicar no GitHub Pages

1. Envie o projeto para um repositório público no GitHub
2. Em **Settings → Pages**, escolha **Deploy from a branch**, o ramo `main` e a pasta `/ (root)`
3. Em um ou dois minutos o painel fica em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`

## Limitações

- Os valores são estimativas de modelos meteorológicos para um ponto no centro de cada cidade, não medições de estações. A chuva varia muito de um bairro para outro, e os modelos costumam subestimar chuvas muito fortes e localizadas, o que afeta também os recordes.
- A maré é sempre a do porto do Recife. O horário da maré é quase o mesmo em toda a costa da região, e Camaragibe não tem praia.
- A altura do mar vem de um modelo global e serve para ver o horário das marés, não para navegação.
- As faixas de chuva e o critério de atenção (5 mm por hora, até 2 horas da maré alta) são deste painel. **Não são os alertas oficiais.** Para isso, acompanhe a [APAC](https://www.apac.pe.gov.br/) e a Defesa Civil (199).

## Próximos passos

- [ ] Escolher o bairro dentro do Recife
- [ ] Notificação no navegador quando surgir um período de atenção
- [ ] Mostrar os alertas oficiais da APAC ao lado da previsão

## Créditos

- Dados meteorológicos: [Open-Meteo](https://open-meteo.com/), licença [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Gráficos: [Chart.js](https://www.chartjs.org/) (licença MIT, em `vendor/`)
- Fonte: Atkinson Hyperlegible Next, do Braille Institute (licença SIL Open Font)
