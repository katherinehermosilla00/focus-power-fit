"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import LogoFocus from "../components/LogoFocus";
import { useRouter } from "next/navigation";
import { useAuth, fetchConSesion } from "../auth/AuthContext";
import FitBot from "../components/FitBot";
import "./mi-cuenta.css";

type PerfilCliente = {
  cliente: {
    id: number;
    nombre: string;
    email: string;
    rut: string | null;
    telefono: string | null;
    estado: string;
  } | null;
  asignacion: {
    id: number;
    fechaInicio: string;
    fechaTermino: string | null;
    fechaTerminoVigencia: string | null;
    estado: string;
    sesionesTotales: number | null;
    sesionesUtilizadas: number;
    sesionesRestantes: number | null;
  } | null;
  asistencias: {
    id: number;
    fecha: string;
    estado: "Presente" | "Ausente" | "Justificada";
    observaciones: string | null;
  }[];
  plan: {
    id: number;
    nombre: string;
    descripcion?: string | null;
    duracionMeses?: number | null;
    modalidad?: string | null;
    precio?: string | number | null;
  } | null;
  profesor: {
    id: number;
    nombre: string;
    especialidad?: string | null;
    email?: string | null;
    telefono?: string | null;
  } | null;
  horario: {
    id: number;
    diaSemana?: string | null;
    horaInicio?: string | null;
    horaFin?: string | null;
    modalidad?: string | null;
  } | null;
  contrato: {
    id: number;
    nombreArchivo: string;
    fechaInicio?: string | null;
    fechaTermino?: string | null;
    estado?: string | null;
    observaciones?: string | null;
    url?: string;
  } | null;
  proximaClase?: {
    fecha: string;
    inicio: string;
    limiteCancelacion: string;
    horasMinimasCancelacion: number;
    estadoRegistrado: "Presente" | "Ausente" | "Justificada" | null;
    confirmada?: boolean;
  } | null;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

// Vista previa con datos ficticios: solo en desarrollo y si se pide
// expresamente con NEXT_PUBLIC_MODO_DEMO=true. Nunca consulta datos privados.
const MODO_DEMO =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_MODO_DEMO === "true";

const PERFIL_DEMO: PerfilCliente = {
  cliente: { id: 0, nombre: "Cliente de prueba", email: "cliente.demo@ejemplo.cl", rut: null, telefono: null, estado: "Activa" },
  asignacion: { id: 0, fechaInicio: "2026-11-01", fechaTermino: "2027-01-01", fechaTerminoVigencia: "2027-01-01", estado: "Activa", sesionesTotales: 12, sesionesUtilizadas: 4, sesionesRestantes: 8 },
  asistencias: [
    { id: 1, fecha: "2026-11-02", estado: "Presente", observaciones: null },
    { id: 2, fecha: "2026-10-30", estado: "Presente", observaciones: null },
    { id: 3, fecha: "2026-10-28", estado: "Justificada", observaciones: "Sesión justificada (ejemplo)" },
  ],
  plan: { id: 0, nombre: "Plan Individual 12 clases", descripcion: "Entrenamiento personalizado de demostración.", duracionMeses: 2, modalidad: "Individual", precio: 216000 },
  profesor: { id: 0, nombre: "Profesor de ejemplo", especialidad: "Entrenamiento personalizado", email: null, telefono: null },
  horario: { id: 0, diaSemana: "Miércoles", horaInicio: "18:00", horaFin: "19:00", modalidad: "Individual" },
  contrato: null,
  // Pasado mañana a las 18:00, para ver la tarjeta de próxima clase.
  proximaClase: (() => {
    const inicio = new Date();
    inicio.setDate(inicio.getDate() + 2);
    inicio.setHours(18, 0, 0, 0);
    return {
      fecha: inicio.toISOString().slice(0, 10),
      inicio: inicio.toISOString(),
      limiteCancelacion: new Date(inicio.getTime() - 6 * 3_600_000).toISOString(),
      horasMinimasCancelacion: 6,
      estadoRegistrado: null,
      confirmada: false,
    };
  })(),
};

// Modo claro u oscuro de Mi cuenta: lo elige cada cliente (a algunas personas
// les cansa el fondo negro) y se recuerda en su navegador.
const CLAVE_TEMA = "focus-mi-cuenta-tema";
const EVENTO_TEMA = "focus-tema-cambiado";

function suscribirTema(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO_TEMA, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO_TEMA, avisar);
  };
}

function leerTemaClaro() {
  try {
    return window.localStorage.getItem(CLAVE_TEMA) === "claro";
  } catch {
    return false;
  }
}

function guardarTema(claro: boolean) {
  try {
    window.localStorage.setItem(CLAVE_TEMA, claro ? "claro" : "oscuro");
  } catch {
    // Sin almacenamiento (modo privado estricto): el cambio dura esta visita.
  }
  window.dispatchEvent(new Event(EVENTO_TEMA));
}

function useTemaClaro() {
  return useSyncExternalStore(suscribirTema, leerTemaClaro, () => false);
}

// MySQL entrega las horas con segundos (18:00:00).
function horaCorta(hora?: string | null) {
  return hora ? hora.slice(0, 5) : "";
}

function mostrarFecha(fecha: string) {
  const [anio, mes, dia] = fecha.slice(0, 10).split("-");
  return `${dia}/${mes}/${anio}`;
}

// Día y hora locales de una fecha ISO, por ejemplo «lunes 16/11 a las 12:00».
function mostrarDiaHora(iso: string) {
  const fecha = new Date(iso);
  const dia = fecha.toLocaleDateString("es-CL", { weekday: "long", day: "2-digit", month: "2-digit" });
  const hora = fecha.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${dia.replace(",", "")} a las ${hora}`;
}

export default function MiCuentaPage() {
  const router = useRouter();
  const { usuario, cargando, token, logout } = useAuth();
  const temaClaro = useTemaClaro();

  const [perfil, setPerfil] = useState<PerfilCliente | null>(MODO_DEMO ? PERFIL_DEMO : null);
  const [cargandoPerfil, setCargandoPerfil] = useState(!MODO_DEMO);
  const [errorContrato, setErrorContrato] = useState("");
  const [cancelandoClase, setCancelandoClase] = useState(false);
  const [confirmandoClase, setConfirmandoClase] = useState(false);
  const [mensajeClase, setMensajeClase] = useState("");
  const [errorClase, setErrorClase] = useState("");

  const cargarPerfil = useCallback(async () => {
    try {
      const respuesta = await fetchConSesion(
        `${API_URL}/api/clientes/mi-dashboard`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!respuesta.ok) {
        throw new Error("No se pudo cargar la información del cliente");
      }

      const data = await respuesta.json();

      setPerfil(data);
    } catch (error) {
      console.error("Error al cargar dashboard:", error);
    } finally {
      setCargandoPerfil(false);
    }
  }, [token]);

  useEffect(() => {
    if (MODO_DEMO) return;
    if (cargando) return;

    if (!usuario) {
      router.replace("/login");
      return;
    }

    if (usuario.rol !== "cliente") {
      router.replace("/admin");
      return;
    }

    void Promise.resolve().then(cargarPerfil);
  }, [usuario, cargando, router, cargarPerfil]);

  const cerrarSesion = () => {
    if (MODO_DEMO) {
      router.push("/");
      return;
    }
    logout();
    router.replace("/login");
  };

  if (!MODO_DEMO && (cargando || cargandoPerfil)) {
    return (
      <main className={`mc mc-cargando${temaClaro ? " mc-claro" : ""}`}>
        <p>Cargando información de tu cuenta...</p>
      </main>
    );
  }

  if (!MODO_DEMO && (!usuario || usuario.rol !== "cliente")) {
    return (
      <main className={`mc mc-cargando${temaClaro ? " mc-claro" : ""}`}>
        <p>Verificando acceso...</p>
      </main>
    );
  }

  const abrirContrato = async () => {
    if (MODO_DEMO || !perfil?.contrato || !token) return;

    const ventana = window.open("about:blank", "_blank");
    if (!ventana) {
      setErrorContrato("Permite las ventanas emergentes para abrir el contrato.");
      return;
    }

    try {
      setErrorContrato("");
      const respuesta = await fetchConSesion(
        `${API_URL}/api/contratos/${perfil.contrato.id}/archivo`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!respuesta.ok) {
        const data = await respuesta.json();
        throw new Error(data.mensaje || "No se pudo abrir el contrato.");
      }

      const archivo = URL.createObjectURL(await respuesta.blob());
      ventana.location.href = archivo;
    } catch (error) {
      console.error("Error al abrir el contrato:", error);
      ventana.close();
      setErrorContrato(
        error instanceof Error ? error.message : "No se pudo abrir el contrato."
      );
    }
  };

  const confirmarClase = async () => {
    const clase = perfil?.proximaClase;
    if (MODO_DEMO || !clase || !token || confirmandoClase) return;

    setConfirmandoClase(true);
    setMensajeClase("");
    setErrorClase("");

    try {
      const respuesta = await fetchConSesion(
        `${API_URL}/api/clientes/mi-clase/confirmar`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ fecha: clase.fecha }),
        }
      );
      const data = await respuesta.json().catch(() => ({}));

      if (!respuesta.ok) {
        throw new Error(data.mensaje || "No se pudo confirmar la clase.");
      }

      setMensajeClase(data.mensaje || "Confirmaste tu clase.");
      await cargarPerfil();
    } catch (error) {
      setErrorClase(
        error instanceof Error ? error.message : "No se pudo confirmar la clase."
      );
    } finally {
      setConfirmandoClase(false);
    }
  };

  const cancelarClase = async () => {
    const clase = perfil?.proximaClase;
    if (MODO_DEMO || !clase || !token || cancelandoClase) return;

    // Contrato, cláusula 10: fuera de plazo ya no se puede cancelar.
    if (plazoVencido(clase.limiteCancelacion)) return;

    const pregunta = `¿Cancelar tu clase del ${mostrarDiaHora(clase.inicio)}? Avisas a tiempo, así que no la pierdes.`;

    if (!window.confirm(pregunta)) return;

    setCancelandoClase(true);
    setMensajeClase("");
    setErrorClase("");

    try {
      const respuesta = await fetchConSesion(
        `${API_URL}/api/clientes/mi-clase/cancelar`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ fecha: clase.fecha }),
        }
      );
      const data = await respuesta.json().catch(() => ({}));

      if (!respuesta.ok) {
        throw new Error(data.mensaje || "No se pudo cancelar la clase.");
      }

      setMensajeClase(data.mensaje || "Tu clase fue cancelada.");
      await cargarPerfil();
    } catch (error) {
      console.error("Error al cancelar la clase:", error);
      setErrorClase(
        error instanceof Error ? error.message : "No se pudo cancelar la clase."
      );
    } finally {
      setCancelandoClase(false);
    }
  };

  const nombre = perfil?.cliente?.nombre || usuario?.nombre || "Cliente";
  const primerNombre = nombre.split(" ")[0];
  const asignacion = perfil?.asignacion ?? null;
  const congelada = asignacion?.estado === "Congelada";
  const totales = asignacion?.sesionesTotales ?? null;
  const restantes = asignacion?.sesionesRestantes ?? null;
  const avance =
    totales && restantes !== null ? Math.min(100, Math.max(0, ((totales - restantes) / totales) * 100)) : 0;
  const dias = diasRestantes(asignacion?.fechaTerminoVigencia ?? null);
  const clase = perfil?.proximaClase ?? null;
  const conteo = (estado: "Presente" | "Ausente" | "Justificada") =>
    perfil?.asistencias?.filter((asistencia) => asistencia.estado === estado).length ?? 0;

  return (
    <main className={`mc${temaClaro ? " mc-claro" : ""}`}>
      <header className="mc-barra">
        <div className="mc-barra-contenido">
          <Link href="/" className="mc-logo" aria-label="Ir al inicio">
            <LogoFocus alto={38} />
          </Link>
          <nav className="mc-nav" aria-label="Opciones de la cuenta">
            <button
              type="button"
              className="mc-tema"
              aria-pressed={temaClaro}
              onClick={() => guardarTema(!temaClaro)}
              title={temaClaro ? "Cambiar a fondo negro" : "Cambiar a fondo blanco"}
            >
              <span aria-hidden="true">{temaClaro ? "☾" : "☀"}</span>
              {temaClaro ? "Modo oscuro" : "Modo claro"}
            </button>
            <Link href="/" className="mc-nav-enlace">Inicio</Link>
            <Link href="/recuperar" className="mc-nav-enlace">Cambiar contraseña</Link>
            <button type="button" onClick={cerrarSesion} className="mc-boton mc-boton-rojo mc-boton-chico">
              {MODO_DEMO ? "Salir de vista previa" : "Cerrar sesión"}
            </button>
          </nav>
        </div>
      </header>

      <div className="mc-contenido">
        {/* BIENVENIDA Y PRÓXIMA CLASE */}
        <section className="mc-hero">
          <div className="mc-saludo">
            <p className="mc-etiqueta">Tu espacio personal</p>
            <h1>
              ¡Hola, <span>{primerNombre}</span>!
            </h1>
            <p className="mc-texto">
              Aquí ves tu plan, tu próxima clase y tu avance. Cada sesión cuenta.
            </p>
            <div className="mc-chips">
              <span className={`mc-chip ${perfil?.cliente?.estado === "Inactiva" ? "mc-chip-gris" : "mc-chip-verde"}`}>
                Cuenta {(perfil?.cliente?.estado || "Activa").toLowerCase()}
              </span>
              {perfil?.plan && <span className="mc-chip">{perfil.plan.nombre}</span>}
              {congelada && <span className="mc-chip mc-chip-ambar">Plan congelado</span>}
            </div>
          </div>

          <article className="mc-clase" aria-labelledby="mc-clase-titulo">
            <p id="mc-clase-titulo" className="mc-etiqueta">Tu próxima clase</p>

            {clase ? (
              <>
                <p className="mc-clase-dia">{diaLargo(clase.inicio)}</p>
                <p className="mc-clase-hora">
                  {horaDe(clase.inicio)}
                  {perfil?.horario?.horaFin ? ` – ${horaCorta(perfil.horario.horaFin)}` : ""}
                </p>
                {perfil?.profesor && (
                  <p className="mc-clase-profe">
                    con <strong>{perfil.profesor.nombre}</strong>
                  </p>
                )}

                {clase.estadoRegistrado ? (
                  <p className={`mc-aviso ${clase.estadoRegistrado === "Ausente" ? "mc-aviso-rojo" : "mc-aviso-verde"}`}>
                    {clase.estadoRegistrado === "Justificada"
                      ? "Cancelaste esta clase a tiempo: no la pierdes."
                      : clase.estadoRegistrado === "Ausente"
                        ? "Cancelaste esta clase fuera de plazo: la clase se pierde."
                        : "Esta clase ya está registrada."}
                  </p>
                ) : plazoVencido(clase.limiteCancelacion) ? (
                  <p className="mc-clase-nota">
                    Tu clase quedó confirmada: el plazo para cancelar venció el{" "}
                    {mostrarDiaHora(clase.limiteCancelacion)}. Según tu contrato, si no asistes, la
                    sesión se considera realizada.
                  </p>
                ) : (
                  <>
                    {clase.confirmada ? (
                      <p className="mc-aviso mc-aviso-verde">Confirmaste tu clase. ¡Te esperamos!</p>
                    ) : (
                      <button
                        type="button"
                        onClick={confirmarClase}
                        disabled={confirmandoClase || cancelandoClase}
                        className="mc-boton mc-boton-blanco"
                      >
                        {confirmandoClase ? "Confirmando..." : "Confirmar clase"}
                      </button>
                    )}
                    <p className="mc-clase-nota">
                      Puedes cancelarla sin perderla hasta el {mostrarDiaHora(clase.limiteCancelacion)} (
                      {clase.horasMinimasCancelacion} horas hábiles antes, dentro del horario del local).
                      {!clase.confirmada &&
                        " Si no confirmas ni cancelas antes de ese plazo, tu clase se dará por confirmada de igual manera."}
                    </p>
                    <button
                      type="button"
                      onClick={cancelarClase}
                      disabled={cancelandoClase || confirmandoClase}
                      className="mc-boton mc-boton-borde"
                    >
                      {cancelandoClase ? "Cancelando..." : "Cancelar clase"}
                    </button>
                  </>
                )}
              </>
            ) : perfil?.horario ? (
              <>
                <p className="mc-clase-dia">{perfil.horario.diaSemana}</p>
                <p className="mc-clase-hora">
                  {horaCorta(perfil.horario.horaInicio)} – {horaCorta(perfil.horario.horaFin)}
                </p>
                <p className="mc-clase-nota">
                  {congelada
                    ? "Tu plan está congelado: no hay clases programadas por ahora."
                    : "Tu clase de esta semana aparecerá aquí cuando se acerque."}
                </p>
              </>
            ) : (
              <p className="mc-clase-nota">
                Aún no tienes una clase asignada. El equipo de Focus Power Fit te la asignará pronto.
              </p>
            )}

            {mensajeClase && <p role="status" className="mc-aviso mc-aviso-verde">{mensajeClase}</p>}
            {errorClase && <p role="alert" className="mc-aviso mc-aviso-rojo">{errorClase}</p>}
          </article>
        </section>

        {/* RESUMEN */}
        <section className="mc-resumen" aria-label="Resumen de tu plan">
          <article className="mc-tarjeta">
            <div className="mc-tarjeta-cabeza">
              <p className="mc-tarjeta-titulo">Sesiones disponibles</p>
              <Icono nombre="sesiones" />
            </div>
            {asignacion && totales !== null ? (
              <>
                <p className="mc-numero">
                  {restantes}
                  <small> de {totales}</small>
                </p>
                <div className="mc-progreso" role="progressbar" aria-valuemin={0} aria-valuemax={totales}
                  aria-valuenow={asignacion.sesionesUtilizadas} aria-label="Sesiones utilizadas">
                  <span style={{ width: `${avance}%` }} />
                </div>
                <p className="mc-tarjeta-pie">{asignacion.sesionesUtilizadas} utilizadas</p>
              </>
            ) : (
              <>
                <p className="mc-numero">{asignacion ? asignacion.sesionesUtilizadas : "—"}</p>
                <p className="mc-tarjeta-pie">{asignacion ? "sesiones utilizadas" : "Sin plan asignado"}</p>
              </>
            )}
          </article>

          <article className="mc-tarjeta">
            <div className="mc-tarjeta-cabeza">
              <p className="mc-tarjeta-titulo">Vigencia del plan</p>
              <Icono nombre="calendario" />
            </div>
            {asignacion ? (
              <>
                <p className="mc-numero">
                  {dias !== null ? (dias > 0 ? dias : 0) : "∞"}
                  <small> {dias === 1 ? "día" : "días"}</small>
                </p>
                <p className="mc-tarjeta-pie">
                  {asignacion.fechaTerminoVigencia
                    ? `Hasta el ${mostrarFecha(asignacion.fechaTerminoVigencia)}`
                    : "Sin fecha de término"}
                </p>
              </>
            ) : (
              <>
                <p className="mc-numero">—</p>
                <p className="mc-tarjeta-pie">Sin plan asignado</p>
              </>
            )}
          </article>

          <article className="mc-tarjeta">
            <div className="mc-tarjeta-cabeza">
              <p className="mc-tarjeta-titulo">Mi plan</p>
              <Icono nombre="plan" />
            </div>
            <p className="mc-tarjeta-valor">{perfil?.plan?.nombre ?? "Sin plan asignado"}</p>
            <p className="mc-tarjeta-pie">
              {perfil?.plan
                ? [perfil.plan.modalidad, perfil.plan.duracionMeses ? `${perfil.plan.duracionMeses} meses` : null]
                    .filter(Boolean)
                    .join(" · ") || "Plan personalizado"
                : "Consulta con el gimnasio"}
            </p>
          </article>

          <article className="mc-tarjeta">
            <div className="mc-tarjeta-cabeza">
              <p className="mc-tarjeta-titulo">Mi contrato</p>
              <Icono nombre="contrato" />
            </div>
            <p className="mc-tarjeta-valor">
              {perfil?.contrato ? `Contrato ${(perfil.contrato.estado || "vigente").toLowerCase()}` : "Sin contrato"}
            </p>
            {perfil?.contrato ? (
              <button type="button" onClick={abrirContrato} className="mc-enlace">
                Ver contrato →
              </button>
            ) : (
              <p className="mc-tarjeta-pie">Aún no está disponible</p>
            )}
            {errorContrato && <p role="alert" className="mc-aviso mc-aviso-rojo">{errorContrato}</p>}
          </article>
        </section>

        {/* PROFESOR Y SESIONES */}
        <div className="mc-columnas">
          <section className="mc-panel">
            <h2 className="mc-panel-titulo"><Icono nombre="profesor" />Mi <span>profesor</span></h2>

            {perfil?.profesor ? (
              <div className="mc-profe">
                <div className="mc-avatar" aria-hidden="true">{iniciales(perfil.profesor.nombre)}</div>
                <div>
                  <p className="mc-profe-nombre">{perfil.profesor.nombre}</p>
                  <p className="mc-texto">{perfil.profesor.especialidad || "Entrenador Focus Power Fit"}</p>
                  <div className="mc-contacto">
                    {perfil.profesor.email && (
                      <a href={`mailto:${perfil.profesor.email}`}>{perfil.profesor.email}</a>
                    )}
                    {perfil.profesor.telefono && (
                      <a href={`tel:${perfil.profesor.telefono.replace(/\s/g, "")}`}>{perfil.profesor.telefono}</a>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="mc-vacio">Aún no tienes profesor asignado.</p>
            )}

            {perfil?.horario && (
              <dl className="mc-datos mc-datos-horario">
                <div>
                  <dt>Día</dt>
                  <dd>{perfil.horario.diaSemana || "—"}</dd>
                </div>
                <div>
                  <dt>Hora</dt>
                  <dd>
                    {horaCorta(perfil.horario.horaInicio)} – {horaCorta(perfil.horario.horaFin)}
                  </dd>
                </div>
                <div>
                  <dt>Modalidad</dt>
                  <dd>{perfil.horario.modalidad || "—"}</dd>
                </div>
              </dl>
            )}
            <p className="mc-nota">
              Para cambiar de profesor u horario, coordina con Focus Power Fit.
            </p>
          </section>

          <section className="mc-panel">
            <h2 className="mc-panel-titulo"><Icono nombre="historial" />Historial de <span>sesiones</span></h2>

            {!perfil?.asistencias?.length ? (
              <p className="mc-vacio">Todavía no hay sesiones registradas. ¡Tu primera clase te espera!</p>
            ) : (
              <>
                <div className="mc-conteo">
                  <span className="mc-conteo-verde">{conteo("Presente")} presentes</span>
                  <span className="mc-conteo-ambar">{conteo("Justificada")} justificadas</span>
                  <span className="mc-conteo-rojo">{conteo("Ausente")} ausentes</span>
                </div>
                <ol className="mc-historial">
                  {perfil.asistencias.map((asistencia) => (
                    <li key={asistencia.id} className={`mc-historial-${asistencia.estado.toLowerCase()}`}>
                      <div>
                        <p className="mc-historial-fecha">{fechaConDia(asistencia.fecha)}</p>
                        {asistencia.observaciones && <p className="mc-texto">{asistencia.observaciones}</p>}
                      </div>
                      <span className="mc-estado">{asistencia.estado}</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        </div>

        {/* DATOS */}
        <div className="mc-columnas">
          <section className="mc-panel">
            <h2 className="mc-panel-titulo"><Icono nombre="datos" /><span>Mis</span> datos</h2>
            <dl className="mc-datos">
              <div>
                <dt>Nombre</dt>
                <dd>{perfil?.cliente?.nombre || "No disponible"}</dd>
              </div>
              <div>
                <dt>Correo</dt>
                <dd>{perfil?.cliente?.email || "No disponible"}</dd>
              </div>
              <div>
                <dt>RUT</dt>
                <dd>{perfil?.cliente?.rut || "No disponible"}</dd>
              </div>
              <div>
                <dt>Teléfono</dt>
                <dd>{perfil?.cliente?.telefono || "No disponible"}</dd>
              </div>
            </dl>
          </section>

          <section className="mc-panel">
            <h2 className="mc-panel-titulo"><Icono nombre="plan" />Detalle del <span>plan</span></h2>
            {perfil?.plan ? (
              <>
                <dl className="mc-datos">
                  <div>
                    <dt>Plan</dt>
                    <dd>{perfil.plan.nombre}</dd>
                  </div>
                  <div>
                    <dt>Modalidad</dt>
                    <dd>{perfil.plan.modalidad || "No especificada"}</dd>
                  </div>
                  <div>
                    <dt>Duración</dt>
                    <dd>{perfil.plan.duracionMeses ? `${perfil.plan.duracionMeses} meses` : "No especificada"}</dd>
                  </div>
                  <div>
                    <dt>Inicio</dt>
                    <dd>{asignacion ? mostrarFecha(asignacion.fechaInicio) : "—"}</dd>
                  </div>
                </dl>
                {perfil.plan.descripcion && <p className="mc-texto mc-descripcion">{perfil.plan.descripcion}</p>}
              </>
            ) : (
              <p className="mc-vacio">Todavía no tienes un plan asignado.</p>
            )}
          </section>
        </div>
      </div>

      <footer className="mc-pie">
        <span>© {new Date().getFullYear()} Focus Power Fit</span>
        <Link href="/">Volver al inicio</Link>
      </footer>

      <FitBot />
    </main>
  );
}

// Íconos de línea (24×24) para las tarjetas y los títulos.
const TRAZOS: Record<string, string> = {
  sesiones: "M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12",
  calendario: "M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 12h3v3H8z",
  plan: "M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z",
  contrato: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h4",
  profesor: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  historial: "M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4",
  datos: "M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 16a3 3 0 0 1 6 0M14 10h4M14 14h3",
};

function Icono({ nombre }: { nombre: keyof typeof TRAZOS }) {
  return (
    <span className="mc-icono" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={TRAZOS[nombre]} />
      </svg>
    </span>
  );
}

function iniciales(nombre: string) {
  return nombre
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase())
    .join("");
}

// True si ya pasó el plazo para cancelar la clase.
function plazoVencido(limite: string) {
  return Date.now() > new Date(limite).getTime();
}

// Días que quedan hasta la fecha (YYYY-MM-DD), o null si no hay fecha.
function diasRestantes(fecha: string | null) {
  if (!fecha) return null;
  const [anio, mes, dia] = fecha.slice(0, 10).split("-").map(Number);
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  return Math.round((new Date(anio, mes - 1, dia).getTime() - hoy.getTime()) / 86_400_000);
}

function capitalizar(texto: string) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// «Martes 10 de diciembre».
function diaLargo(iso: string) {
  return capitalizar(
    new Date(iso).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" })
  );
}

function horaDe(iso: string) {
  return new Date(iso).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });
}

// «Lun 02/11/2026».
function fechaConDia(fecha: string) {
  const [anio, mes, dia] = fecha.slice(0, 10).split("-").map(Number);
  const nombreDia = new Date(anio, mes - 1, dia).toLocaleDateString("es-CL", { weekday: "short" });
  return `${capitalizar(nombreDia.replace(".", ""))} ${mostrarFecha(fecha)}`;
}
