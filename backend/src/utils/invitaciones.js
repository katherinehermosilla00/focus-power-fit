// Invitación para que un cliente cargado por el gimnasio (por ejemplo, desde
// los Excel de las sucursales) cree su contraseña. Se guarda como un
// recordatorio de tipo "Otro" con este título: así lo envía el proceso de
// recordatorios y el administrador ve en Recordatorios si salió.
export const TITULO_INVITACION = "Activa tu cuenta en Focus Power Fit";

// Un cliente invitado hace menos de estos días no se vuelve a invitar.
export const DIAS_ENTRE_INVITACIONES = 7;

export const mensajeInvitacion = (cliente) =>
  [
    `Hola ${String(cliente.nombres || cliente.nombre || "").trim() || "cliente"},`,
    "Focus Power Fit ya tiene tu ficha en su nueva plataforma. Crea tu contraseña para ver tu plan, tus sesiones y tu contrato, y para confirmar o cancelar tus clases.",
    "Presiona Activar mi cuenta y escribe este mismo correo. Te enviaremos un código y solo tendrás que crear tu contraseña: tus datos ya están cargados.",
  ].join("\n");
