// Importado PRIMEIRO pelo app.js: os outros módulos leem o armazenamento ao carregar, então os
// dados que vieram do endereço antigo têm que ser gravados antes de todos.
import { receberDados } from "./migrar.js";

export const trouxeDados = receberDados();
