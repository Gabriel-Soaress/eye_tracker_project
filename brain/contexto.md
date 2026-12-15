# Projeto de Rastreamento Ocular Acessível
## Democratizando a tecnologia de interação pelo olhar

### 1. A essência do projeto

Este projeto nasce de uma ideia simples, mas com um potencial de impacto enorme: tornar a tecnologia de rastreamento ocular mais acessível, reduzindo drasticamente seu custo sem abrir mão de qualidade, precisão e confiabilidade.

Atualmente, existem equipamentos especializados capazes de identificar para onde uma pessoa está olhando e transformar essa informação em comandos para computadores e outros dispositivos. Essa tecnologia permite que pessoas com limitações motoras severas continuem interagindo com o mundo digital, mesmo quando não conseguem utilizar as mãos, falar ou realizar movimentos voluntários convencionais.

Entretanto, esses equipamentos ainda podem representar um investimento elevado, limitando seu acesso justamente para pessoas que mais poderiam se beneficiar deles.

A proposta é investigar como podemos reproduzir essa capacidade utilizando um dispositivo que já está presente na vida de bilhões de pessoas: o smartphone.

**Não queremos reinventar a tecnologia de rastreamento ocular. Queremos torná-la mais acessível, utilizando inteligência artificial e software para aproveitar ao máximo um hardware convencional.**

### 2. O objetivo principal

Desenvolver um sistema capaz de transformar a câmera frontal de um smartphone em um rastreador ocular funcional.

O celular deverá capturar imagens dos olhos do usuário, identificar suas características visuais e estimar a direção do olhar. A partir dessas informações, o sistema deverá calcular coordenadas que representem o ponto para o qual a pessoa está olhando.

A inteligência artificial terá um papel fundamental nesse processo, auxiliando na interpretação das imagens, na correção de imprecisões, na adaptação às características individuais do usuário e na melhoria contínua da estimativa do olhar.

O resultado esperado é um fluxo de informações simples e universal:

**Olhos → Câmera → Inteligência artificial → Coordenadas do olhar.**

Essas coordenadas serão a principal saída do sistema e poderão ser utilizadas por diferentes aplicações, sem que cada aplicação precise desenvolver seu próprio mecanismo de rastreamento.

### 3. O papel da inteligência artificial

A inteligência artificial não será apenas um recurso complementar, mas uma das principais ferramentas para viabilizar o projeto.

O desafio de utilizar uma câmera convencional está nas limitações do hardware. Diferentemente de equipamentos especializados, smartphones não necessariamente possuem iluminação infravermelha, sensores específicos ou câmeras posicionadas exclusivamente para rastreamento ocular.

A proposta é investigar como algoritmos de visão computacional e modelos de aprendizado de máquina podem compensar parte dessas limitações.

Entre suas responsabilidades estarão:

- Identificação dos olhos, íris, pupila e características faciais.
- Estimativa da direção do olhar a partir das imagens capturadas.
- Correção de desvios e oscilações na estimativa das coordenadas.
- Adaptação às características individuais de cada usuário.
- Compensação de pequenas movimentações da cabeça.
- Melhoria da precisão por meio de calibração personalizada.
- Identificação de situações em que não há confiança suficiente para emitir um comando.

Não se pretende necessariamente utilizar inteligência artificial em todas as etapas. Métodos tradicionais de processamento de imagens, geometria e filtragem poderão ser combinados com modelos de aprendizado de máquina, priorizando precisão, velocidade e eficiência computacional.

Uma das possibilidades é utilizar modelos previamente treinados e adaptá-los individualmente, evitando a necessidade de treinar uma inteligência artificial completa para cada usuário.

### 4. Arquitetura central do sistema

A primeira versão será concentrada em um único dispositivo: o smartphone.

O processamento deverá ocorrer preferencialmente no próprio aparelho, reduzindo dependências externas, custos de infraestrutura e problemas de conectividade.

O funcionamento conceitual será dividido em etapas:

**1. Captura:** a câmera frontal registra continuamente os olhos e o rosto do usuário.

**2. Detecção:** algoritmos de visão computacional identificam as regiões relevantes da imagem.

**3. Interpretação:** um modelo inteligente analisa as características visuais e estima a direção do olhar.

**4. Calibração e correção:** o sistema adapta a estimativa às características do usuário e corrige possíveis imprecisões.

**5. Conversão:** a direção estimada é transformada em coordenadas X e Y, correspondentes ao ponto de atenção na área de interação.

**6. Disponibilização:** as coordenadas são entregues a uma interface ou aplicação que poderá utilizá-las para interpretar as ações do usuário.

O objetivo é que esse processo aconteça em tempo real, com baixa latência e estabilidade suficiente para permitir uma interação natural.

### 5. A importância da calibração

Cada pessoa possui características oculares, posicionamento, distância da câmera e padrões de movimentação diferentes.

Por isso, não podemos depender exclusivamente de um modelo genérico que tente funcionar igualmente para todos.

O sistema deverá possuir um mecanismo de calibração individual, permitindo estabelecer relações entre posições conhecidas na tela e as características observadas pela câmera.

Com isso, será possível personalizar a estimativa do olhar e reduzir erros sistemáticos.

A calibração também deverá considerar a facilidade de uso. Para pessoas com limitações motoras, exigir muitos movimentos ou procedimentos complexos pode inviabilizar a utilização do equipamento.

### 6. Filosofia do projeto

O projeto será guiado por quatro princípios fundamentais:

**Acessibilidade econômica:** reduzir a dependência de equipamentos especializados e proprietários, aproveitando componentes convencionais.

**Qualidade:** não confundir baixo custo com baixa qualidade. A precisão e a confiabilidade são requisitos centrais, principalmente porque o sistema poderá ser utilizado como meio de comunicação.

**Universalidade:** desenvolver um mecanismo de rastreamento que possa ser utilizado por diferentes aplicações e dispositivos.

**Privacidade e autonomia:** priorizar processamento local, reduzir a necessidade de envio de imagens a servidores externos e oferecer ao usuário controle sobre seus próprios dados.

O sucesso do projeto não será medido apenas pela capacidade de identificar olhos em uma imagem, mas pela capacidade de transformar essa identificação em uma ferramenta realmente utilizável.

### 7. Aplicações futuras

Embora o objetivo inicial seja desenvolver o mecanismo de rastreamento ocular, sua arquitetura permitirá diversas aplicações futuras.

Essas possibilidades não representam requisitos da primeira versão, mas demonstram o potencial da tecnologia desenvolvida.

**Comunicação assistiva**

Desenvolvimento de uma interface na qual o usuário poderá selecionar letras, palavras e frases com o olhar, convertendo suas escolhas em áudio por meio de síntese de voz.

Uma possibilidade adicional será a utilização de vozes sintéticas personalizadas, permitindo preservar características da voz original de pessoas que perderam a capacidade de falar.

**Controle de computadores**

O smartphone poderá funcionar como um sensor externo, transmitindo as coordenadas do olhar para um computador Windows. Isso permitiria desenvolver sistemas de controle ocular para navegação, seleção de elementos e utilização de aplicações.

**Equipamentos dedicados**

Futuramente, o mecanismo poderá ser executado em placas e computadores compactos, permitindo desenvolver dispositivos específicos de acessibilidade, com telas maiores e estruturas próprias.

**Integração com cadeiras de rodas**

Uma possibilidade de evolução é desenvolver equipamentos portáteis ou integrados a cadeiras de rodas, permitindo que a tecnologia acompanhe o usuário em diferentes ambientes.

**Automação e controle do ambiente**

As coordenadas do olhar também poderão ser utilizadas como entrada para sistemas de automação residencial, permitindo controlar iluminação, televisão e outros dispositivos compatíveis.

### 8. Etapas iniciais de desenvolvimento

O desenvolvimento deverá priorizar a validação da tecnologia central antes da construção de aplicações mais complexas.

1. Estudar pesquisas e soluções existentes de rastreamento ocular por câmeras RGB convencionais.
2. Desenvolver uma primeira prova de conceito utilizando a câmera frontal de um smartphone.
3. Implementar a identificação dos olhos e a extração de características visuais.
4. Integrar um modelo de estimativa do olhar.
5. Desenvolver a calibração personalizada.
6. Converter as estimativas em coordenadas X e Y.
7. Criar uma interface experimental que apresente visualmente o ponto estimado do olhar.
8. Avaliar precisão, estabilidade, latência e comportamento em diferentes condições.
9. Comparar os resultados com equipamentos de rastreamento ocular especializados, quando possível.

Somente depois de validar o rastreamento será interessante avançar para as aplicações de comunicação, controle de computadores e hardware dedicado.

### 9. Como medir o sucesso

O projeto deverá ser avaliado por critérios técnicos e de usabilidade.

Entre os principais indicadores estarão:

- Precisão das coordenadas estimadas.
- Frequência de atualização do rastreamento.
- Latência entre o movimento ocular e a atualização do ponto.
- Estabilidade das coordenadas.
- Taxa de seleções corretas e falsos acionamentos.
- Tempo e dificuldade de calibração.
- Consumo de bateria e processamento.
- Funcionamento em diferentes condições de iluminação e posicionamento.

Um sistema que funciona apenas em condições ideais não será suficiente. Precisamos buscar uma solução robusta, adaptável e confiável.

### 10. Visão final

A visão deste projeto é desenvolver uma tecnologia de rastreamento ocular acessível, capaz de transformar dispositivos convencionais em ferramentas de interação pelo olhar.

O smartphone representa o ponto de partida, não necessariamente o formato definitivo.

A inteligência artificial será utilizada para extrair o máximo de qualidade possível de câmeras convencionais, compensando limitações de hardware e adaptando o rastreamento às características de cada usuário.

A partir de um mecanismo confiável de conversão do olhar em coordenadas, será possível construir diferentes soluções sem depender de equipamentos especializados e excessivamente caros.

Mais do que desenvolver um novo sistema de controle, queremos ampliar o acesso a uma tecnologia que pode representar comunicação, independência e autonomia.

**A proposta central é simples: transformar uma câmera comum em uma ferramenta capaz de devolver possibilidades de interação a quem mais precisa delas.**
