export function renderHome(app: HTMLElement) {
  app.innerHTML = `
    <main class="home">
      <h1>Olhar</h1>
      <p class="lead">Protótipo de rastreamento ocular acessível usando a câmera do celular.<br/>Todo o processamento acontece no aparelho — nenhuma imagem é enviada.</p>
      <div class="cards">
        <a class="card" href="#/pc">
          <h2>💻 PC + celular</h2>
          <p>Abra <b>no computador</b>. O celular vira o sensor (lê um QR code) e o olhar controla a tela do PC.</p>
        </a>
        <a class="card" href="#/local">
          <h2>📱 Só celular</h2>
          <p>Rastreamento e calibração no próprio celular. Bom para testar rápido.</p>
        </a>
        <a class="card" href="#/sensor">
          <h2>📷 Usar como sensor</h2>
          <p>No celular: digitar o código mostrado no PC (se não for usar o QR code).</p>
        </a>
      </div>
      <p class="hint">Dica: boa iluminação no rosto e celular firme (apoiado) melhoram muito a precisão.</p>
    </main>`;
}
