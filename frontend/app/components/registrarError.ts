import axios from "axios";

// Imprime en la consola solo los errores inesperados (servidor caído, error
// 500). Una respuesta 4xx es una regla del sistema, por ejemplo «la clase no
// tiene cupos»: la página ya la muestra como mensaje y no es una falla.
export function registrarError(contexto: string, error: unknown) {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;

  if (status !== undefined && status >= 400 && status < 500) return;

  console.error(contexto, error);
}
