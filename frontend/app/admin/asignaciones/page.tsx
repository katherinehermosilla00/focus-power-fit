"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

import axios from "axios";

import { useRouter } from "next/navigation";

import { useAuth } from "../../auth/AuthContext";

import Link from "next/link";
import { useCerrarSolo } from "../../components/useCerrarSolo";
import { registrarError } from "../../components/registrarError";

type Cliente = {

  id: number;

  nombre: string;

  email: string | null;

  rut: string | null;

};

type Plan = {

  id: number;

  nombre: string;

  modalidad: "Individual" | "Compartido" | null;

  duracionMeses: number | null;

  precio: string | number | null;

  estado: "Activo" | "Inactivo";

};

type Profesor = {

  id: number;

  nombre: string;

  especialidad: string | null;

};

type Horario = {

  id: number;

  diaSemana: string;

  horaInicio: string;

  horaFin: string;

  modalidad: "Individual" | "Compartido";

  estado: "Activo" | "Inactivo";

  profesor: Profesor | null;

};

type Asignacion = {

  id: number;

  clienteId: number;

  fechaInicio: string;

  fechaTermino: string | null;

  estado: "Activa" | "Finalizada" | "Congelada";

  observaciones: string | null;

  cliente: Cliente | null;

  plan: Plan | null;

  horario: Horario | null;

};

const API_BASE = `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}/api`;

function mensajeError(error: unknown, mensajePredeterminado: string) {

  if (axios.isAxiosError<{ mensaje?: string }>(error)) {

    return error.response?.data?.mensaje ?? mensajePredeterminado;

  }

  return mensajePredeterminado;

}

function horaCorta(hora: string) {

  return hora.slice(0, 5);

}

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

// Profesor, día y hora de la clase: el administrador los elige directamente.
type Agenda = { profesorId: string; diaSemana: string; horaInicio: string; horaFin: string };

const AGENDA_VACIA: Agenda = { profesorId: "", diaSemana: "", horaInicio: "", horaFin: "" };

function agendaDe(horario: Horario | null): Agenda {
  if (!horario) return AGENDA_VACIA;
  return {
    profesorId: horario.profesor ? String(horario.profesor.id) : "",
    diaSemana: horario.diaSemana,
    horaInicio: horaCorta(horario.horaInicio),
    horaFin: horaCorta(horario.horaFin),
  };
}

function problemaAgenda(agenda: Agenda) {
  if (!agenda.profesorId || !agenda.diaSemana || !agenda.horaInicio || !agenda.horaFin) {
    return "Selecciona profesor, día, hora de inicio y hora de término.";
  }
  if (agenda.horaFin <= agenda.horaInicio) {
    return "La hora de término debe ser posterior a la de inicio.";
  }
  return "";
}

// Las clases duran una hora: al elegir el inicio se propone el término.
function unaHoraDespues(hora: string) {
  const [h, m] = hora.split(":").map(Number);
  return `${String(Math.min(h + 1, 23)).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

type EstadoAsignacion = Asignacion["estado"];

// Cambios de estado disponibles desde cada estado.
const ACCIONES: Record<EstadoAsignacion, { estado: EstadoAsignacion; texto: string }[]> = {
  Activa: [
    { estado: "Congelada", texto: "Congelar" },
    { estado: "Finalizada", texto: "Finalizar" },
  ],
  Congelada: [
    { estado: "Activa", texto: "Reactivar" },
    { estado: "Finalizada", texto: "Finalizar" },
  ],
  Finalizada: [{ estado: "Activa", texto: "Reactivar" }],
};

export default function AsignacionesPage() {

  const router = useRouter();

  const { usuario, token, cargando } = useAuth();

  const [clientes, setClientes] = useState<Cliente[]>([]);

  const [planes, setPlanes] = useState<Plan[]>([]);

  const [horarios, setHorarios] = useState<Horario[]>([]);

  const [profesores, setProfesores] = useState<Profesor[]>([]);

  const [asignaciones, setAsignaciones] = useState<Asignacion[]>([]);

  const [clienteId, setClienteId] = useState("");

  const [busquedaRutCliente, setBusquedaRutCliente] = useState("");

  const [planId, setPlanId] = useState("");

  const [agenda, setAgenda] = useState<Agenda>(AGENDA_VACIA);

  const [editando, setEditando] = useState<{ asignacion: Asignacion; agenda: Agenda } | null>(null);

  const [fechaInicio, setFechaInicio] = useState("");

  const [fechaTermino, setFechaTermino] = useState("");

  const [observaciones, setObservaciones] = useState("");

  const [cargandoDatos, setCargandoDatos] = useState(true);

  const [guardando, setGuardando] = useState(false);

  const [mensaje, setMensaje] = useState("");
  useCerrarSolo(mensaje, setMensaje);

  const [errorFormulario, setErrorFormulario] = useState("");

  const [errorCarga, setErrorCarga] = useState("");
  const [busquedaListado, setBusquedaListado] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("Todas");
  const [pagina, setPagina] = useState(1);
  const [procesandoId, setProcesandoId] = useState<number | null>(null);
  const [mensajeListado, setMensajeListado] = useState("");
  useCerrarSolo(mensajeListado, setMensajeListado);
  const [errorListado, setErrorListado] = useState("");

  useEffect(() => {

    if (cargando) return;

    if (!usuario) {

      router.replace("/login");

      return;

    }

    if (usuario.rol !== "admin") {

      router.replace("/mi-cuenta");

    }

  }, [cargando, router, usuario]);

  const cargarDatos = useCallback(async () => {

    if (!token) return;

    try {

      const config = { headers: { Authorization: `Bearer ${token}` } };

      const [clientesRes, planesRes, horariosRes, asignacionesRes, profesoresRes] =

        await Promise.all([

          axios.get<Cliente[]>(`${API_BASE}/clientes`, config),

          axios.get<Plan[]>(`${API_BASE}/planes`, config),

          axios.get<Horario[]>(`${API_BASE}/horarios`, config),

          axios.get<Asignacion[]>(`${API_BASE}/asignaciones`, config),

          axios.get<Profesor[]>(`${API_BASE}/profesores`, config),

        ]);

      setClientes(clientesRes.data);

      setPlanes(planesRes.data);

      setHorarios(horariosRes.data);

      setAsignaciones(asignacionesRes.data);

      setProfesores(profesoresRes.data);

      setErrorCarga("");

    } catch (error) {

      registrarError("Error al cargar datos de asignaciones:", error);

      setErrorCarga(mensajeError(error, "No se pudieron cargar los datos."));

    } finally {

      setCargandoDatos(false);

    }

  }, [token]);

  // Tras crear o cambiar una asignación cambian las asignaciones y, si se creó
  // una clase nueva, los horarios: no hace falta volver a descargar el resto.
  const recargarAsignaciones = useCallback(async () => {
    if (!token) return;

    const config = { headers: { Authorization: `Bearer ${token}` } };
    const [asignacionesRes, horariosRes] = await Promise.all([
      axios.get<Asignacion[]>(`${API_BASE}/asignaciones`, config),
      axios.get<Horario[]>(`${API_BASE}/horarios`, config),
    ]);

    setAsignaciones(asignacionesRes.data);
    setHorarios(horariosRes.data);
  }, [token]);

  const reintentarCarga = () => {

    setCargandoDatos(true);

    setErrorCarga("");

    void cargarDatos();

  };

  useEffect(() => {

    if (!cargando && usuario?.rol === "admin" && token) {

      void Promise.resolve().then(cargarDatos);

    }

  }, [cargando, cargarDatos, token, usuario]);

  const planesActivos = useMemo(

    () => planes.filter((plan) => plan.estado === "Activo"),

    [planes]

  );

  const horariosActivos = useMemo(

    () => horarios.filter((horario) => horario.estado === "Activo"),

    [horarios]

  );

  const planSeleccionado = planesActivos.find((plan) => String(plan.id) === planId);

  // Un plan congelado sigue siendo el plan del cliente y conserva su cupo.
  const clientesConAsignacionActiva = useMemo(

    () =>

      new Set(

        asignaciones

          .filter((asignacion) => asignacion.estado !== "Finalizada")

          .map((asignacion) => asignacion.clienteId)

      ),

    [asignaciones]

  );

  const clientesDisponibles = clientes.filter(

    (cliente) => !clientesConAsignacionActiva.has(cliente.id)

  );

  const rutBuscado = busquedaRutCliente

    .trim()

    .replace(/[.\s-]/g, "")

    .toLowerCase();

  const clientesFiltrados = clientesDisponibles.filter((cliente) =>

    (cliente.rut ?? "")

      .replace(/[.\s-]/g, "")

      .toLowerCase()

      .includes(rutBuscado)

  );

  const clienteSeleccionado = clientesDisponibles.find(

    (cliente) => String(cliente.id) === clienteId

  );

  const opcionesCliente = clienteSeleccionado &&

    !clientesFiltrados.some((cliente) => cliente.id === clienteSeleccionado.id)

    ? [clienteSeleccionado, ...clientesFiltrados]

    : clientesFiltrados;

  const asignacionesFiltradas = useMemo(() => {
    const texto = busquedaListado.trim().toLocaleLowerCase("es-CL");
    return asignaciones.filter((asignacion) => {
      if (filtroEstado !== "Todas" && asignacion.estado !== filtroEstado) return false;
      const contenido = [asignacion.cliente?.nombre, asignacion.cliente?.rut,
        asignacion.plan?.nombre, asignacion.horario?.profesor?.nombre]
        .filter(Boolean).join(" ").toLocaleLowerCase("es-CL");
      return contenido.includes(texto);
    });
  }, [asignaciones, busquedaListado, filtroEstado]);

  const cantidadActivas = asignaciones.filter((a) => a.estado === "Activa").length;
  const cantidadFinalizadas = asignaciones.filter((a) => a.estado === "Finalizada").length;
  const cantidadCongeladas = asignaciones.filter((a) => a.estado === "Congelada").length;

  const porPagina = 10;
  const totalPaginas = Math.max(1, Math.ceil(asignacionesFiltradas.length / porPagina));
  const paginaActual = Math.min(pagina, totalPaginas);
  const asignacionesPagina = asignacionesFiltradas.slice((paginaActual - 1) * porPagina, paginaActual * porPagina);

  const guardarAsignacion = async (evento: FormEvent<HTMLFormElement>) => {

    evento.preventDefault();

    if (!token) {
      setErrorFormulario("Tu sesión ha expirado. Vuelve a iniciar sesión.");
      return;
    }

    if (!clienteId || !planId || !fechaInicio) {
      setErrorFormulario("Selecciona cliente, plan y fecha de inicio.");
      return;
    }

    const problema = problemaAgenda(agenda);
    if (problema) {
      setErrorFormulario(problema);
      return;
    }

    if (fechaTermino && fechaTermino < fechaInicio) {
      setErrorFormulario("La fecha de término no puede ser anterior al inicio.");
      return;
    }

    setGuardando(true);

    setMensaje("");

    setErrorFormulario("");

    try {

      await axios.post(

        `${API_BASE}/asignaciones`,

        {

          clienteId: Number(clienteId),

          planId: Number(planId),

          ...agenda,

          profesorId: Number(agenda.profesorId),

          fechaInicio,

          fechaTermino: fechaTermino || null,

          observaciones: observaciones.trim() || null,

        },

        { headers: { Authorization: `Bearer ${token}` } }

      );

      setClienteId("");

      setBusquedaRutCliente("");

      setPlanId("");

      setAgenda(AGENDA_VACIA);

      setFechaInicio("");

      setFechaTermino("");

      setObservaciones("");

      setMensaje("Asignación creada correctamente.");

      await recargarAsignaciones();

    } catch (error) {

      registrarError("Error al crear asignación:", error);

      setErrorFormulario(

        mensajeError(error, "No se pudo crear la asignación.")

      );

    } finally {

      setGuardando(false);

    }

  };

  const cambiarEstado = async (
    asignacion: Asignacion,
    nuevoEstado: EstadoAsignacion
  ) => {
    if (!token || procesandoId !== null) return;

    const cliente = asignacion.cliente?.nombre ?? "este cliente";
    const avisos: Record<EstadoAsignacion, string> = {
      Finalizada: `¿Finalizar la asignación de ${cliente}? Su historial de asistencia se conserva y podrá recibir un nuevo plan.`,
      Congelada: `¿Congelar la asignación de ${cliente}? Conserva su cupo, pero no se registrarán asistencias ni recordatorios mientras esté congelada.`,
      Activa: `¿Reactivar la asignación de ${cliente}?`,
    };

    if (!window.confirm(avisos[nuevoEstado])) return;

    setProcesandoId(asignacion.id);
    setMensajeListado("");
    setErrorListado("");

    try {
      await axios.put(
        `${API_BASE}/asignaciones/${asignacion.id}`,
        { estado: nuevoEstado },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      await recargarAsignaciones();
      setMensajeListado(`Asignación de ${cliente}: ${nuevoEstado.toLowerCase()}.`);
    } catch (error) {
      registrarError("Error al cambiar el estado de la asignación:", error);
      setErrorListado(
        mensajeError(error, "No se pudo cambiar el estado de la asignación.")
      );
    } finally {
      setProcesandoId(null);
    }
  };

  // Cliente que ya no va o se dio de baja: se elimina por completo.
  const eliminarCliente = async (asignacion: Asignacion) => {
    if (!token || procesandoId !== null) return;

    const cliente = asignacion.cliente?.nombre ?? "este cliente";
    if (!window.confirm(`¿Eliminar a ${cliente} por completo? Se borrarán su ficha, su cuenta, sus asignaciones, asistencias, recordatorios y contratos, y las clases que eran solo suyas. Los pagos se conservan sin sus datos. No se puede deshacer.`)) return;

    setProcesandoId(asignacion.id);
    setMensajeListado("");
    setErrorListado("");

    try {
      await axios.delete(`${API_BASE}/clientes/${asignacion.clienteId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (editando?.asignacion.clienteId === asignacion.clienteId) setEditando(null);
      await cargarDatos();
      setMensajeListado(`${cliente} fue eliminado por completo. Sus pagos se conservan.`);
    } catch (error) {
      registrarError("Error al eliminar cliente:", error);
      setErrorListado(mensajeError(error, "No se pudo eliminar el cliente."));
    } finally {
      setProcesandoId(null);
    }
  };

  const guardarCambioAgenda = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!token || !editando || procesandoId !== null) return;

    const { asignacion, agenda: nueva } = editando;
    const problema = problemaAgenda(nueva);
    if (problema) {
      setErrorListado(problema);
      return;
    }

    const cliente = asignacion.cliente?.nombre ?? "este cliente";
    setProcesandoId(asignacion.id);
    setMensajeListado("");
    setErrorListado("");

    try {
      await axios.put(
        `${API_BASE}/asignaciones/${asignacion.id}`,
        { ...nueva, profesorId: Number(nueva.profesorId) },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      await recargarAsignaciones();
      setEditando(null);
      const profesor = profesores.find((p) => String(p.id) === nueva.profesorId)?.nombre ?? "el profesor";
      setMensajeListado(
        `${cliente} ahora tiene clase con ${profesor} el ${nueva.diaSemana.toLowerCase()} a las ${nueva.horaInicio}. Sus próximos recordatorios llevarán estos datos.`
      );
    } catch (error) {
      registrarError("Error al cambiar profesor u horario:", error);
      setErrorListado(mensajeError(error, "No se pudo cambiar el profesor u horario."));
    } finally {
      setProcesandoId(null);
    }
  };

  // Campos de profesor, día y hora, usados al crear y al cambiar una asignación.
  const camposAgenda = (
    valor: Agenda,
    cambiar: (agenda: Agenda) => void,
    id: string,
    modalidad?: Plan["modalidad"]
  ) => {
    const clasesDelProfesor = horariosActivos.filter(
      (h) => String(h.profesor?.id ?? "") === valor.profesorId && (!modalidad || h.modalidad === modalidad)
    );

    return (
      <>
        <div className="asig-field">
          <label htmlFor={`${id}-profesor`}>Profesor</label>
          <select id={`${id}-profesor`} required value={valor.profesorId}
            disabled={cargandoDatos || profesores.length === 0}
            onChange={(e) => cambiar({ ...valor, profesorId: e.target.value })}>
            <option value="">Seleccionar profesor</option>
            {profesores.map((p) => <option key={p.id} value={p.id}>
              {p.nombre}{p.especialidad ? ` — ${p.especialidad}` : ""}
            </option>)}
          </select>
          {!cargandoDatos && profesores.length === 0 && (
            <small>
              No hay profesores registrados. Agrégalos en{" "}
              <Link href="/admin/profesores">Gestión de profesores</Link>.
            </small>
          )}
        </div>
        {clasesDelProfesor.length > 0 && (
          <div className="asig-field">
            <label htmlFor={`${id}-clase`}>Clases que ya tiene este profesor (opcional)</label>
            <select id={`${id}-clase`} value=""
              onChange={(e) => {
                const clase = clasesDelProfesor.find((h) => String(h.id) === e.target.value);
                if (clase) cambiar(agendaDe(clase));
              }}>
              <option value="">Elegir una para completar día y hora</option>
              {clasesDelProfesor.map((h) => <option key={h.id} value={h.id}>
                {h.diaSemana}, {horaCorta(h.horaInicio)}–{horaCorta(h.horaFin)} · {h.modalidad}
              </option>)}
            </select>
          </div>
        )}
        <div className="asig-field">
          <label htmlFor={`${id}-dia`}>Día</label>
          <select id={`${id}-dia`} required value={valor.diaSemana}
            onChange={(e) => cambiar({ ...valor, diaSemana: e.target.value })}>
            <option value="">Seleccionar día</option>
            {DIAS.map((dia) => <option key={dia} value={dia}>{dia}</option>)}
          </select>
        </div>
        <div className="asig-date-grid">
          <div className="asig-field">
            <label htmlFor={`${id}-inicio`}>Hora de inicio</label>
            <input id={`${id}-inicio`} type="time" required value={valor.horaInicio}
              onChange={(e) => cambiar({
                ...valor,
                horaInicio: e.target.value,
                horaFin: !valor.horaFin && e.target.value ? unaHoraDespues(e.target.value) : valor.horaFin,
              })} />
          </div>
          <div className="asig-field">
            <label htmlFor={`${id}-fin`}>Hora de término</label>
            <input id={`${id}-fin`} type="time" required min={valor.horaInicio || undefined} value={valor.horaFin}
              onChange={(e) => cambiar({ ...valor, horaFin: e.target.value })} />
          </div>
        </div>
      </>
    );
  };

  if (cargando) {

    return (

      <main className="min-h-screen bg-black text-white flex items-center justify-center">

        Cargando...

      </main>

    );

  }

  if (!usuario || usuario.rol !== "admin") {

    return (

      <main className="min-h-screen bg-black text-white flex items-center justify-center">

        Verificando acceso...

      </main>

    );

  }

  return (
    <main className="asignaciones-redisenadas">
      <header className="asig-header">
        <div>
          <p className="asig-eyebrow">PANEL ADMINISTRATIVO / ASIGNACIONES</p>
          <h1>Gestión de <span>Asignaciones</span></h1>
          <p className="asig-subtitle">Asigna a cada cliente su plan, su profesor y el día y la hora de su clase.</p>
        </div>
        <Link href="/admin" className="asig-back">Volver al panel</Link>
      </header>

      <section className="asig-kpis" aria-label="Resumen de asignaciones">
        {[
          { titulo: "Total de asignaciones", valor: asignaciones.length },
          { titulo: "Activas", valor: cantidadActivas },
          { titulo: "Finalizadas", valor: cantidadFinalizadas },
          { titulo: "Congeladas", valor: cantidadCongeladas },
        ].map((item) => (
          <article className="asig-kpi" key={item.titulo} style={{ borderLeft: "4px solid #dc2626" }}>
            <span>{item.titulo}</span>
            <strong>{item.valor}</strong>
          </article>
        ))}
      </section>

      {errorCarga && (
        <div className="asig-alert asig-error" role="alert">
          <span>{errorCarga}</span>
          <button type="button" onClick={reintentarCarga} className="asig-button asig-button-outline">Reintentar</button>
        </div>
      )}

      <div className="asig-layout">
        <section className="asig-panel">
          <p className="asig-eyebrow">FORMULARIO</p><h2>Nueva asignación</h2>
          <p className="asig-muted">Elige el cliente, su plan y con qué profesor, qué día y a qué hora entrena. Si el profesor no tiene esa clase, se crea sola.</p>
          <form className="asig-form" onSubmit={guardarAsignacion}>
            <div className="asig-field">
              <label htmlFor="busqueda-rut-cliente">Buscar cliente por RUT</label>
              <input id="busqueda-rut-cliente" type="search" placeholder="Ej.: 12.345.678-9"
                value={busquedaRutCliente} onChange={(e) => setBusquedaRutCliente(e.target.value)} />
            </div>
            <div className="asig-field">
              <label htmlFor="cliente">Cliente</label>
              <select id="cliente" required value={clienteId} onChange={(e) => setClienteId(e.target.value)}
                disabled={cargandoDatos || clientesDisponibles.length === 0}>
                <option value="">Seleccionar cliente</option>
                {opcionesCliente.map((c) => <option key={c.id} value={c.id}>{c.nombre} — {c.rut || "Sin RUT"}</option>)}
              </select>
              {!cargandoDatos && clientesDisponibles.length === 0 && <small>No hay clientes disponibles sin asignación activa.</small>}
              {!cargandoDatos && clientesDisponibles.length > 0 && clientesFiltrados.length === 0 && <small>No se encontraron clientes con ese RUT.</small>}
            </div>
            <div className="asig-field">
              <label htmlFor="plan">Plan activo</label>
              <select id="plan" required value={planId} disabled={cargandoDatos || planesActivos.length === 0}
                onChange={(e) => setPlanId(e.target.value)}>
                <option value="">Seleccionar plan</option>
                {planesActivos.map((p) => <option key={p.id} value={p.id}>
                  {p.nombre}{p.modalidad ? ` — ${p.modalidad}` : ""}{p.duracionMeses ? ` — ${p.duracionMeses} meses` : ""}
                </option>)}
              </select>
            </div>
            {camposAgenda(agenda, setAgenda, "nueva", planSeleccionado?.modalidad)}
            <div className="asig-date-grid">
              <div className="asig-field">
                <label htmlFor="fechaInicio">Fecha de inicio</label>
                <input id="fechaInicio" type="date" required value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} />
              </div>
              <div className="asig-field">
                <label htmlFor="fechaTermino">Fecha de término</label>
                <input id="fechaTermino" type="date" min={fechaInicio || undefined} value={fechaTermino} onChange={(e) => setFechaTermino(e.target.value)} />
              </div>
            </div>
            <div className="asig-field">
              <label htmlFor="observaciones">Observaciones</label>
              <textarea id="observaciones" rows={3} placeholder="Información adicional (opcional)"
                value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
            </div>
            {mensaje && <div className="asig-alert asig-success" role="status">{mensaje}</div>}
            {errorFormulario && <div className="asig-alert asig-error" role="alert">{errorFormulario}</div>}
            <button className="asig-button asig-button-primary asig-submit" type="submit"
              disabled={guardando || cargandoDatos || Boolean(errorCarga)}>
              {guardando ? "Guardando..." : "Crear asignación"}
            </button>
          </form>
        </section>

        <section className="asig-panel asig-results">
          <div className="asig-heading">
            <div>
              <p className="asig-eyebrow">DIRECTORIO</p><h2>Asignaciones registradas</h2>
              <p className="asig-muted">Mostrando {asignacionesFiltradas.length} de {asignaciones.length} asignaciones</p>
            </div>
            <button type="button" className="asig-button asig-button-outline" onClick={reintentarCarga} disabled={cargandoDatos}>Actualizar</button>
          </div>
          <div className="asig-filters">
            <input type="search" aria-label="Buscar asignaciones" placeholder="Buscar cliente, RUT, plan o profesor"
              value={busquedaListado} onChange={(e) => { setBusquedaListado(e.target.value); setPagina(1); }} />
            <select aria-label="Filtrar por estado" value={filtroEstado}
              onChange={(e) => { setFiltroEstado(e.target.value); setPagina(1); }}>
              <option value="Todas">Todos los estados</option>
              <option value="Activa">Activas</option>
              <option value="Finalizada">Finalizadas</option>
              <option value="Congelada">Congeladas</option>
            </select>
          </div>
          {mensajeListado && <div className="asig-alert asig-success" role="status">{mensajeListado}</div>}
          {errorListado && <div className="asig-alert asig-error" role="alert">{errorListado}</div>}
          {editando && (
            <form className="asig-form asig-editor" onSubmit={guardarCambioAgenda}>
              <h3>Cambiar profesor u horario de {editando.asignacion.cliente?.nombre ?? "este cliente"}</h3>
              <p className="asig-muted">
                Los recordatorios pendientes se vuelven a generar con el nuevo profesor, día y hora.
              </p>
              {camposAgenda(
                editando.agenda,
                (nueva) => setEditando({ ...editando, agenda: nueva }),
                "cambio",
                editando.asignacion.plan?.modalidad
              )}
              <div className="asig-acciones">
                <button type="submit" className="asig-button asig-button-primary" disabled={procesandoId !== null}>
                  {procesandoId === editando.asignacion.id ? "Guardando..." : "Guardar cambio"}
                </button>
                <button type="button" className="asig-button asig-button-outline" disabled={procesandoId !== null}
                  onClick={() => setEditando(null)}>
                  Cancelar
                </button>
              </div>
            </form>
          )}
          {cargandoDatos ? <p className="asig-empty">Cargando asignaciones...</p> : asignacionesFiltradas.length === 0 ? (
            <p className="asig-empty">{asignaciones.length === 0 ? "Todavía no hay asignaciones." : "No hay resultados para los filtros seleccionados."}</p>
          ) : (
            <>
              <div className="asig-table-scroll">
                <table className="asig-table">
                  <thead><tr><th>Cliente</th><th>Plan</th><th>Profesor / horario</th><th>Vigencia</th><th>Estado</th><th>Acciones</th></tr></thead>
                  <tbody>
                    {asignacionesPagina.map((a) => (
                      <tr key={a.id}>
                        <td><strong>{a.cliente?.nombre ?? "Cliente"}</strong><small>{a.cliente?.rut ?? a.cliente?.email ?? "Sin contacto"}</small></td>
                        <td>{a.plan?.nombre ?? "No disponible"}</td>
                        <td><strong>{a.horario?.profesor?.nombre ?? "No disponible"}</strong><small>{a.horario ? `${a.horario.diaSemana}, ${horaCorta(a.horario.horaInicio)}–${horaCorta(a.horario.horaFin)}` : "Sin horario"}</small></td>
                        <td><span>{a.fechaInicio}</span><small>{a.fechaTermino ? `Hasta ${a.fechaTermino}` : "Sin término"}</small></td>
                        <td><span className={`asig-status asig-status-${a.estado.toLowerCase()}`}>{a.estado}</span></td>
                        <td>
                          <div className="asig-acciones">
                            {(ACCIONES[a.estado] ?? []).map((accion) => (
                              <button
                                key={accion.estado}
                                type="button"
                                className="asig-button asig-button-outline asig-button-small"
                                disabled={procesandoId !== null}
                                aria-label={`${accion.texto} la asignación de ${a.cliente?.nombre ?? "este cliente"}`}
                                onClick={() => void cambiarEstado(a, accion.estado)}
                              >
                                {procesandoId === a.id ? "..." : accion.texto}
                              </button>
                            ))}
                            {a.estado !== "Finalizada" && (
                              <button
                                type="button"
                                className="asig-button asig-button-outline asig-button-small"
                                disabled={procesandoId !== null}
                                aria-label={`Cambiar profesor u horario de ${a.cliente?.nombre ?? "este cliente"}`}
                                onClick={() => {
                                  setErrorListado("");
                                  setEditando({ asignacion: a, agenda: agendaDe(a.horario) });
                                }}
                              >
                                Cambiar profesor u horario
                              </button>
                            )}
                            <button
                              type="button"
                              className="asig-button asig-button-danger asig-button-small"
                              disabled={procesandoId !== null}
                              aria-label={`Eliminar por completo a ${a.cliente?.nombre ?? "este cliente"}`}
                              onClick={() => void eliminarCliente(a)}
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
              <div className="asig-pagination">
                <span>Página {paginaActual} de {totalPaginas}</span>
                <div>
                  <button type="button" disabled={paginaActual === 1} onClick={() => setPagina(paginaActual - 1)}>Anterior</button>
                  <button type="button" disabled={paginaActual === totalPaginas} onClick={() => setPagina(paginaActual + 1)}>Siguiente</button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
      <style jsx>{`
        .asignaciones-redisenadas { box-sizing: border-box; min-height: 100vh; padding: 28px clamp(16px,2.5vw,36px) 44px; background: #000 !important; color: #fff; width: 100%; min-width: 0; font-family: Arial, Helvetica, sans-serif; }
        .asignaciones-redisenadas * { box-sizing: border-box; }
        .asig-header { display:flex; align-items:flex-start; justify-content:space-between; gap:24px; margin-bottom:28px; }
        .asig-eyebrow { color:#e3343b; font-size:11px; font-weight:800; letter-spacing:1.5px; margin:0 0 12px; text-transform:uppercase; }
        .asig-header h1 { font-size:clamp(28px,3vw,42px); font-weight:900; line-height:1.15; margin:0 0 12px; color:#fff; }
        .asig-header h1 span { color:#dc2626; }
        .asig-subtitle { color:#b3b3b3; font-size:14px; line-height:1.6; margin:0; }
        .asig-back { display:inline-flex; align-items:center; justify-content:center; text-decoration:none; white-space:nowrap; border:1px solid #444; border-radius:9px; background:#202024; color:#fff; padding:14px 20px; font-size:13px; font-weight:700; }
        .asig-back:hover { background:#dc2626; border-color:#dc2626; color:#fff; }
        .asig-back:focus-visible { outline:2px solid #dc2626; outline-offset:3px; }
        .asig-kpis { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 16px; margin: 24px 0; }
        .asig-kpi { min-width: 0; background: #000; border: 1px solid #404040; border-radius: 16px; padding: 22px; display: flex; flex-direction: column; gap: 12px; }
        .asig-kpi span { color: #c4c4c4; font-size: 14px; }
        .asig-kpi strong { color: white; font-size: 32px; line-height: 1; }
        .asig-layout { display: grid; grid-template-columns: minmax(300px, 0.9fr) minmax(0, 1.7fr); gap: 20px; align-items: start; }
        .asig-panel { min-width: 0; background: #000; border: 1px solid #404040; border-radius: 16px; padding: 24px; }
        .asig-panel h2 { font-size: 21px; font-weight: 700; color: white; margin: 0 0 8px; }
        .asig-muted { color: #b8b8b8; font-size: 13px; margin: 0; line-height: 1.55; }
        .asig-form { display: flex; flex-direction: column; gap: 15px; margin-top: 22px; }
        .asig-field { min-width: 0; display: flex; flex-direction: column; gap: 7px; }
        .asig-field label { color: #eee; font-weight: 600; font-size: 13px; }
        .asig-field small { color: #ffb3b3; font-size: 12px; }
        .asig-field input, .asig-field select, .asig-field textarea, .asig-filters input, .asig-filters select { width: 100%; min-width: 0; background: #000; color: #fff; border: 1px solid #414141; border-radius: 10px; padding: 11px 12px; font-size: 14px; color-scheme: dark; }
        .asig-field input:focus, .asig-field select:focus, .asig-field textarea:focus, .asig-filters input:focus, .asig-filters select:focus { outline: 2px solid #c72b31; outline-offset: 1px; }
        .asig-date-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 12px; }
        .asig-button { border-radius: 10px; padding: 10px 16px; font-size: 13px; font-weight: 700; cursor: pointer; border: 1px solid transparent; }
        .asig-button:disabled, .asig-pagination button:disabled { opacity: .5; cursor: not-allowed; }
        .asig-button-primary { background: #b91c1c; color: #fff; }
        .asig-button-primary:hover:not(:disabled) { background: #991b1b; }
        .asig-button-outline { background: #000; border-color: #555; color: #fff; }
        .asig-button-outline:hover:not(:disabled) { border-color: #c52228; }
        .asig-submit { width: 100%; }
        .asig-alert { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 12px; border-radius: 10px; margin: 10px 0; font-size: 13px; }
        .asig-error { background: #3b1719; border: 1px solid #a32c32; color: #ffd3d3; }
        .asig-success { background: #143626; border: 1px solid #327a52; color: #c6f5d9; }
        .asig-heading { display: flex; justify-content: space-between; align-items: start; gap: 16px; margin-bottom: 20px; }
        .asig-filters { display: grid; grid-template-columns: minmax(0, 1fr) minmax(150px, .42fr); gap: 12px; margin-bottom: 18px; }
        .asig-table-scroll { overflow-x: auto; width: 100%; }
        .asig-table { border-collapse: collapse; width: 100%; min-width: 820px; text-align: left; }
        .asig-acciones { display: flex; flex-wrap: wrap; gap: 6px; }
        .asig-editor { margin: 0 0 20px; padding: 18px; border: 1px solid #a32c32; border-radius: 12px; }
        .asig-editor h3 { margin: 0; font-size: 16px; font-weight: 700; color: #fff; }
        .asig-button-small { padding: 6px 10px; font-size: 12px; }
        .asig-button-danger { background: #000; border-color: #b91c1c; color: #fca5a5; }
        .asig-button-danger:hover:not(:disabled) { background: #b91c1c; color: #fff; }
        .asig-table th { color: #c9c9c9; font-size: 12px; font-weight: 700; background: #000; padding: 14px 12px; border-bottom: 1px solid #444; }
        .asig-table td { color: #eee; font-size: 13px; padding: 16px 12px; border-bottom: 1px solid #333; vertical-align: middle; }
        .asig-table td strong { display: block; font-weight: 600; color: white; }
        .asig-table td small { display: block; color: #aaa; margin-top: 5px; font-size: 12px; }
        .asig-table tbody tr:hover { background: #111; }
        .asig-status { display: inline-flex; padding: 6px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; white-space: nowrap; }
        .asig-status-activa { background: #153b2a; color: #9de5b7; }
        .asig-status-finalizada { background: #111; color: #e0e0e0; }
        .asig-status-congelada { background: #443317; color: #f9d489; }
        .asig-empty { padding: 35px 10px; color: #b8b8b8; text-align: center; }
        .asig-pagination { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 20px; color: #bbb; font-size: 13px; }
        .asig-pagination div { display: flex; gap: 8px; }
        .asig-pagination button { padding: 9px 14px; border: 1px solid #484848; background: #000; color: white; border-radius: 9px; cursor: pointer; }
        @media (max-width: 1050px) { .asig-header { flex-direction:column; } .asig-layout { grid-template-columns: 1fr; } }
        @media (max-width: 750px) { .asig-kpis { grid-template-columns: repeat(2,minmax(0,1fr)); } .asig-panel { padding: 18px; } }
        @media (max-width: 520px) { .asig-kpis { grid-template-columns: 1fr; } .asig-filters, .asig-date-grid { grid-template-columns: 1fr; } .asig-heading { flex-direction: column; } }
      `}</style>
    </main>
  );
}
