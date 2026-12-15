import './style.css';
import { renderHome } from './ui/home';
import { renderLocal } from './ui/local';
import { renderScreen } from './ui/screen';
import { renderSensor } from './ui/sensor';

const app = document.getElementById('app')!;
const [path, qs] = location.hash.replace(/^#/, '').split('?');
const params = new URLSearchParams(qs ?? '');

switch (path) {
  case '/pc':
    renderScreen(app);
    break;
  case '/local':
    void renderLocal(app);
    break;
  case '/sensor':
    renderSensor(app, params);
    break;
  default:
    renderHome(app);
}

// Cada modo controla câmera/conexão próprias: ao trocar de rota, recarrega para liberar recursos.
addEventListener('hashchange', () => location.reload());
