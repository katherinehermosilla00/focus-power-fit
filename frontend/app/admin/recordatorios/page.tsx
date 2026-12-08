"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "../../auth/AuthContext";
import { useCerrarSolo } from "../../components/useCerrarSolo";
import "../modulo-oscuro.css";

const API_URL = `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}/api`;

type Recordatorio = {
  id: number;
  tipo: "Clase" | "Vencimiento" | "Otro";
  titulo: string;
  mensaje: string;
  fechaEnvio: string;
  estado: "Pendiente" | "Enviado" | "Cancelado";
  confirmadaEn?: string | null;
  cliente?: { nombre: string; email: string | null };
};

type Cliente = { id: number; nombre: string; rut: string | null; email: string | null };

const formatoFecha = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
});

// El aviso de una clase sale 24 horas antes, o 48 si la clase es el domingo o
// el lunes temprano: se toma el mayor (la misma regla que la API).
const AVISO_ANTES_DE_CLASE_MS = 48 * 60 * 60 * 1000;

// Mientras la clase no ocurre, un aviso borrado se vuelve a crear: se cancela.
const claseAunNoOcurre = (recordatorio: Recordatorio) =>
  recordatorio.tipo === "Clase" &&
  new Date(recordatorio.fechaEnvio).getTime() + AVISO_ANTES_DE_CLASE_MS > Date.now();

// Lo que borra «Limpiar historial» (la misma regla que la API).
const entraEnLimpieza = (recordatorio: Recordatorio) =>
  recordatorio.estado !== "Pendiente" && !claseAunNoOcurre(recordatorio);

// Valor para un campo datetime-local: dentro de una hora, en hora local.
const enUnaHora = () => {
  const fecha = new Date(Date.now() + 60 * 60 * 1000);
  fecha.setMinutes(fecha.getMinutes() - fecha.getTimezoneOffset());
  return fecha.toISOString().slice(0, 16);
};

const sinFormatoRut = (texto: string) => texto.replace(/[.\s-]/g, "").toLowerCase();

function mensajeError(error: unknown, predeterminado: string) {
  if (axios.isAxiosError<{ mensaje?: string }>(error)) {
    return error.response?.data?.mensaje ?? predeterminado;
  }
  return predeterminado;
}

export default function RecordatoriosPage() {
  const router = useRouter();
  const { usuario, cargando, token } = useAuth();

  const [recordatorios, setRecordatorios] = useState<Recordatorio[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [filtroEstado, setFiltroEstado] = useState("Todos");
  const [cargandoDatos, setCargandoDatos] = useState(true);
  const [error, setError] = useState("");

  const [busqueda, setBusqueda] = useState("");
  const [clienteId, setClienteId] = useState("");
  const [tipo, setTipo] = useState<"Vencimiento" | "Otro">("Otro");
  const [titulo, setTitulo] = useState("");
  const [mensajeNuevo, setMensajeNuevo] = useState("");
  const [fechaEnvio, setFechaEnvio] = useState(enUnaHora);
  const [guardando, setGuardando] = useState(false);
  const [errorFormulario, setErrorFormulario] = useState("");

  const [procesando, setProcesando] = useState<number | "limpiar" | null>(null);
  const [aviso, setAviso] = useState("");
  useCerrarSolo(aviso, setAviso);

  useEffect(() => {
    if (cargando) return;

    if (!usuario) {
      router.replace("/login");
    } else if (usuario.rol !== "admin") {
      router.replace("/mi-cuenta");
    }
  }, [cargando, usuario, router]);

  const cargarDatos = useCallback(async () => {
    if (!token) return;

    try {
      const config = { headers: { Authorization: `Bearer ${token}` } };
      const [recordatoriosRes, clientesRes] = await Promise.all([
        axios.get<Recordatorio[]>(`${API_URL}/recordatorios`, config),
        axios.get<Cliente[]>(`${API_URL}/clientes`, config),
      ]);

      setRecordatorios(recordatoriosRes.data);
      setClientes(clientesRes.data);
      setError("");
    } catch {
      setError("No se pudieron cargar los recordatorios.");
    } finally {
      setCargandoDatos(false);
    }
  }, [token]);

  useEffect(() => {
    if (!cargando && usuario?.rol === "admin" && token) {
      void Promise.resolve().then(cargarDatos);
    }
  }, [cargando, usuario, token, cargarDatos]);

  const filtrados = useMemo(
    () =>
      filtroEstado === "Todos"
        ? recordatorios
        : recordatorios.filter(({ estado }) => estado === filtroEstado),
    [recordatorios, filtroEstado]
  );

  const contar = (estado: Recordatorio["estado"]) =>
    recordatorios.filter((recordatorio) => recordatorio.estado === estado)
      .length;

  const paraLimpiar = recordatorios.filter(entraEnLimpieza).length;

  const textoBusqueda = busqueda.trim().toLocaleLowerCase("es-CL");
  const clientesFiltrados = clientes.filter(
    (cliente) =>
      !textoBusqueda ||
      cliente.nombre.toLocaleLowerCase("es-CL").includes(textoBusqueda) ||
      (cliente.rut !== null && sinFormatoRut(cliente.rut).includes(sinFormatoRut(textoBusqueda)))
  );
  const clienteElegido = clientes.find((cliente) => String(cliente.id) === clienteId);
  const opcionesCliente =
    clienteElegido && !clientesFiltrados.includes(clienteElegido)
      ? [clienteElegido, ...clientesFiltrados]
      : clientesFiltrados;

  const registrar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!token) return;

    if (!clienteId || !titulo.trim() || !mensajeNuevo.trim() || !fechaEnvio) {
      setErrorFormulario("Completa cliente, título, mensaje y fecha de envío.");
      return;
    }

    if (!clienteElegido?.email) {
      setErrorFormulario("Ese cliente no tiene correo: no se le puede enviar el recordatorio.");
      return;
    }

    setGuardando(true);
    setErrorFormulario("");
    setAviso("");

    try {
      await axios.post(
        `${API_URL}/recordatorios`,
        {
          clienteId: Number(clienteId),
          tipo,
          titulo: titulo.trim(),
          mensaje: mensajeNuevo.trim(),
          fechaEnvio: new Date(fechaEnvio).toISOString(),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setBusqueda("");
      setClienteId("");
      setTipo("Otro");
      setTitulo("");
      setMensajeNuevo("");
      setFechaEnvio(enUnaHora());
      await cargarDatos();
      setAviso(`Recordatorio registrado para ${clienteElegido.nombre}.`);
    } catch (errorEnvio) {
      setErrorFormulario(mensajeError(errorEnvio, "No se pudo registrar el recordatorio."));
    } finally {
      setGuardando(false);
    }
  };

  const ejecutar = async (
    clave: number | "limpiar",
    accion: () => Promise<string>,
    predeterminado: string
  ) => {
    if (procesando !== null) return;

    setProcesando(clave);
    setError("");
    setAviso("");

    try {
      const texto = await accion();
      await cargarDatos();
      setAviso(texto);
    } catch (errorAccion) {
      setError(mensajeError(errorAccion, predeterminado));
    } finally {
      setProcesando(null);
    }
  };

  const config = () => ({ headers: { Authorization: `Bearer ${token}` } });

  const cancelarEnvio = (recordatorio: Recordatorio) => {
    if (!window.confirm(`¿Cancelar el envío de «${recordatorio.titulo}»? El correo no se enviará.`)) return;

    void ejecutar(
      recordatorio.id,
      async () => {
        await axios.put(`${API_URL}/recordatorios/${recordatorio.id}`, { estado: "Cancelado" }, config());
        return "Envío cancelado: el correo no se enviará.";
      },
      "No se pudo cancelar el envío."
    );
  };

  const eliminar = (recordatorio: Recordatorio) => {
    if (!window.confirm(`¿Eliminar «${recordatorio.titulo}» de ${recordatorio.cliente?.nombre ?? "este cliente"}? No se puede deshacer.`)) return;

    void ejecutar(
      recordatorio.id,
      async () => {
        await axios.delete(`${API_URL}/recordatorios/${recordatorio.id}`, config());
        return "Recordatorio eliminado.";
      },
      "No se pudo eliminar el recordatorio."
    );
  };

  const limpiarHistorial = () => {
    if (
      !window.confirm(
        `¿Limpiar el historial? Se eliminarán ${paraLimpiar} recordatorio(s) ya enviados o cancelados. Los pendientes y los de clases que aún no ocurren se mantienen. No se puede deshacer.`
      )
    ) {
      return;
    }

    void ejecutar(
      "limpiar",
      async () => {
        const { data } = await axios.delete<{ eliminados: number }>(
          `${API_URL}/recordatorios/historial`,
          config()
        );
        return `Historial limpio: se eliminaron ${data.eliminados} recordatorio(s).`;
      },
      "No se pudo limpiar el historial."
    );
  };

  if (cargando || usuario?.rol !== "admin") {
    return (
      <main className="admin-clientes">
        <p>{cargando ? "Cargando..." : "Verificando acceso..."}</p>
      </main>
    );
  }

  return (
    <main className="admin-clientes admin-modulo modulo-oscuro">
      <div className="admin-modulo-contenedor">
        <header className="admin-modulo-encabezado">
          <div>
            <p className="admin-modulo-etiqueta">FOCUS POWER FIT</p>
            <h1 className="admin-modulo-titulo">
              Registro de <span>Recordatorios</span>
            </h1>
            <p className="admin-modulo-descripcion">
              El sistema programa y envía los correos 24 horas antes de cada
              clase. Aquí puedes revisarlos, registrar otros avisos, cancelar
              envíos y limpiar el historial.
            </p>
          </div>

          <Link href="/admin" className="clientes-volver fp-btn fp-btn-volver">
            Volver al panel
          </Link>
        </header>

        {error && (
          <div className="admin-alert admin-alert-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {aviso && (
          <div className="admin-alert admin-alert-success" role="status">
            <span>{aviso}</span>
          </div>
        )}

        <section
          className="admin-modulo-resumen"
          aria-label="Resumen de recordatorios"
        >
          {(
            [
              ["Total", recordatorios.length],
              ["Pendientes", contar("Pendiente")],
              ["Enviados", contar("Enviado")],
              ["Cancelados", contar("Cancelado")],
            ] as const
          ).map(([tituloIndicador, valor]) => (
            <article className="admin-modulo-indicador" key={tituloIndicador}>
              <span>{tituloIndicador}</span>
              <strong>{cargandoDatos ? "—" : valor}</strong>
              <p>Recordatorios</p>
            </article>
          ))}
        </section>

        <div className="admin-modulo-distribucion">
          <section className="admin-modulo-panel modulo-panel">
            <h2 className="admin-modulo-panel-titulo">Nuevo recordatorio</h2>
            <p className="admin-modulo-descripcion">
              Un aviso por correo para un cliente, por ejemplo el vencimiento de
              su plan. Los de clase los programa el sistema.
            </p>

            <form onSubmit={registrar} className="admin-modulo-formulario">
              <div className="admin-modulo-campo">
                <label htmlFor="recordatorio-buscar">Buscar cliente por nombre o RUT</label>
                <input
                  id="recordatorio-buscar"
                  type="search"
                  className="admin-modulo-buscador"
                  placeholder="Ej: 12.345.678-9"
                  value={busqueda}
                  onChange={(evento) => setBusqueda(evento.target.value)}
                />
              </div>

              <div className="admin-modulo-campo">
                <label htmlFor="recordatorio-cliente">Cliente *</label>
                <select
                  id="recordatorio-cliente"
                  className="admin-modulo-buscador"
                  required
                  value={clienteId}
                  onChange={(evento) => setClienteId(evento.target.value)}
                >
                  <option value="">Seleccionar cliente</option>
                  {opcionesCliente.map((cliente) => (
                    <option key={cliente.id} value={cliente.id}>
                      {cliente.nombre} — {cliente.email ?? "sin correo"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="admin-modulo-campo">
                <label htmlFor="recordatorio-tipo">Tipo *</label>
                <select
                  id="recordatorio-tipo"
                  className="admin-modulo-buscador"
                  value={tipo}
                  onChange={(evento) => setTipo(evento.target.value as "Vencimiento" | "Otro")}
                >
                  <option value="Otro">Aviso general</option>
                  <option value="Vencimiento">Vencimiento de plan</option>
                </select>
              </div>

              <div className="admin-modulo-campo">
                <label htmlFor="recordatorio-titulo">Asunto del correo *</label>
                <input
                  id="recordatorio-titulo"
                  className="admin-modulo-buscador"
                  required
                  maxLength={255}
                  placeholder="Ej: Tu plan vence la próxima semana"
                  value={titulo}
                  onChange={(evento) => setTitulo(evento.target.value)}
                />
              </div>

              <div className="admin-modulo-campo">
                <label htmlFor="recordatorio-mensaje">Mensaje *</label>
                <textarea
                  id="recordatorio-mensaje"
                  className="admin-modulo-buscador"
                  required
                  rows={4}
                  maxLength={5000}
                  placeholder="Cada línea será un párrafo del correo."
                  value={mensajeNuevo}
                  onChange={(evento) => setMensajeNuevo(evento.target.value)}
                />
              </div>

              <div className="admin-modulo-campo">
                <label htmlFor="recordatorio-fecha">Fecha y hora de envío *</label>
                <input
                  id="recordatorio-fecha"
                  type="datetime-local"
                  className="admin-modulo-buscador"
                  required
                  value={fechaEnvio}
                  onChange={(evento) => setFechaEnvio(evento.target.value)}
                />
              </div>

              {errorFormulario && (
                <p role="alert" className="admin-alert admin-alert-error">
                  {errorFormulario}
                </p>
              )}

              <button
                type="submit"
                className="admin-modulo-boton admin-modulo-boton--principal fp-btn fp-btn-primary"
                disabled={guardando || cargandoDatos}
              >
                {guardando ? "Guardando..." : "Registrar recordatorio"}
              </button>
            </form>
          </section>

          <section className="admin-modulo-panel modulo-panel">
            <div className="modulo-encabezado-listado">
              <h2 className="admin-modulo-panel-titulo">Correos programados</h2>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                <select
                  className="admin-modulo-buscador"
                  style={{ maxWidth: 240 }}
                  aria-label="Filtrar por estado"
                  value={filtroEstado}
                  onChange={(evento) => setFiltroEstado(evento.target.value)}
                >
                  <option value="Todos">Todos los estados</option>
                  <option value="Pendiente">Pendientes</option>
                  <option value="Enviado">Enviados</option>
                  <option value="Cancelado">Cancelados</option>
                </select>

                <button
                  type="button"
                  className="fp-btn fp-btn-danger"
                  disabled={procesando !== null || paraLimpiar === 0}
                  title={
                    paraLimpiar === 0
                      ? "No hay recordatorios enviados o cancelados para limpiar"
                      : undefined
                  }
                  onClick={limpiarHistorial}
                >
                  {procesando === "limpiar"
                    ? "Limpiando..."
                    : `Limpiar historial (${paraLimpiar})`}
                </button>
              </div>
            </div>

            {cargandoDatos ? (
              <div className="admin-modulo-vacio">Cargando recordatorios...</div>
            ) : filtrados.length === 0 ? (
              <div className="admin-modulo-vacio">
                No hay recordatorios para mostrar.
              </div>
            ) : (
              <div className="admin-modulo-tabla-contenedor">
                <table className="admin-modulo-tabla">
                  <thead>
                    <tr>
                      <th>Cliente</th>
                      <th>Recordatorio</th>
                      <th>Envío programado</th>
                      <th>Estado</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((recordatorio) => (
                      <tr key={recordatorio.id}>
                        <td>
                          <strong>
                            {recordatorio.cliente?.nombre ?? "No disponible"}
                          </strong>
                          <p className="modulo-secundario">
                            {recordatorio.cliente?.email ?? "Sin correo"}
                          </p>
                        </td>
                        <td>
                          <strong>{recordatorio.titulo}</strong>
                          <p className="modulo-secundario" style={{ whiteSpace: "pre-line" }}>
                            {recordatorio.mensaje}
                          </p>
                        </td>
                        <td>
                          {formatoFecha.format(new Date(recordatorio.fechaEnvio))}
                        </td>
                        <td>
                          <span
                            className={
                              recordatorio.estado === "Enviado"
                                ? "admin-modulo-estado admin-modulo-estado--activo"
                                : "admin-modulo-estado admin-modulo-estado--inactivo"
                            }
                          >
                            {recordatorio.estado}
                          </span>
                          {recordatorio.confirmadaEn && (
                            <span
                              className="admin-modulo-estado admin-modulo-estado--activo"
                              style={{ marginLeft: 6 }}
                              title={`Confirmó el ${formatoFecha.format(new Date(recordatorio.confirmadaEn))}`}
                            >
                              Confirmó
                            </span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {recordatorio.estado === "Pendiente" && (
                              <button
                                type="button"
                                className="fp-btn fp-btn-secondary"
                                disabled={procesando !== null}
                                onClick={() => cancelarEnvio(recordatorio)}
                              >
                                {procesando === recordatorio.id ? "..." : "Cancelar envío"}
                              </button>
                            )}
                            <button
                              type="button"
                              className="fp-btn fp-btn-danger"
                              disabled={procesando !== null || claseAunNoOcurre(recordatorio)}
                              title={
                                claseAunNoOcurre(recordatorio)
                                  ? "Es de una clase que aún no ocurre: si se borra, el sistema lo vuelve a crear. Podrás eliminarlo cuando pase la clase."
                                  : undefined
                              }
                              onClick={() => eliminar(recordatorio)}
                            >
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
