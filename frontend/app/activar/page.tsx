"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "../auth/AuthContext";
import "../login/login.css";
import "../registro/registro.css";

// Para clientes que el gimnasio ya cargó: confirman su correo con un código y
// solo crean su contraseña. Sus datos se toman de la ficha del gimnasio.
const API = `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}/api/auth/activar`;

const enviar = async (ruta: string, cuerpo: Record<string, unknown>) => {
  const respuesta = await fetch(`${API}${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  const datos = await respuesta.json();

  return { ok: respuesta.ok, mensaje: String(datos.mensaje ?? "") };
};

export default function ActivarPage() {
  const { login } = useAuth();
  const router = useRouter();

  const [etapa, setEtapa] = useState<"correo" | "codigo">("correo");
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [password, setPassword] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [aceptaTerminos, setAceptaTerminos] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const solicitar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setEnviando(true);

    try {
      const resultado = await enviar("", { email });

      if (!resultado.ok) {
        setError(resultado.mensaje || "No se pudo procesar la solicitud.");
        return;
      }

      setMensaje(`${resultado.mensaje}. Revisa también Spam o Promociones.`);
      setEtapa("codigo");
    } catch {
      setError("No se pudo conectar. Inténtalo nuevamente.");
    } finally {
      setEnviando(false);
    }
  };

  const activar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    if (password !== confirmacion) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    if (!aceptaTerminos) {
      setError("Debes aceptar los términos y el tratamiento de tus datos personales.");
      return;
    }

    setEnviando(true);

    try {
      const resultado = await enviar("/confirmar", {
        email,
        codigo,
        password,
        aceptaTerminos,
      });

      if (!resultado.ok) {
        setError(resultado.mensaje || "No se pudo activar la cuenta.");
        return;
      }

      const sesion = await login(email, password);
      router.replace(sesion.ok ? "/mi-cuenta" : "/login");
    } catch {
      setError("No se pudo conectar. Inténtalo nuevamente.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-background" aria-hidden="true" />

      <Link href="/login" className="login-back">
        Volver a iniciar sesión
      </Link>

      <div className="login-shell">
        <section className="login-content" aria-labelledby="activar-titulo">
          <div className="login-intro">
            <p className="login-intro-kicker">Clientes del gimnasio</p>
            <h1 id="activar-titulo" className="login-heading">
              Activa tu cuenta
            </h1>
            <p className="login-intro-text">
              {etapa === "correo"
                ? "Escribe el correo que registraste en el gimnasio. Te enviaremos un código y solo tendrás que crear tu contraseña."
                : mensaje}
            </p>
          </div>

          {etapa === "correo" && (
            <form method="post" onSubmit={solicitar} className="login-form">
              <div className="login-field">
                <label htmlFor="email">Correo electrónico</label>
                <input
                  id="email"
                  className="login-input"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="correo@ejemplo.cl"
                  disabled={enviando}
                  required
                />
              </div>

              {error && <p role="alert" className="login-error">{error}</p>}

              <button type="submit" className="login-submit" disabled={enviando}>
                {enviando ? "Enviando..." : "Enviar código"}
              </button>
            </form>
          )}

          {etapa === "codigo" && (
            <form method="post" onSubmit={activar} className="login-form">
              <div className="login-field">
                <label htmlFor="codigo">Código de 6 dígitos</label>
                <input
                  id="codigo"
                  className="login-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  disabled={enviando}
                  required
                />
              </div>

              <div className="login-field">
                <label htmlFor="password">Crea tu contraseña</label>
                <input
                  id="password"
                  className="login-input"
                  type="password"
                  autoComplete="new-password"
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres, una mayúscula y un número"
                  disabled={enviando}
                  required
                />
              </div>

              <div className="login-field">
                <label htmlFor="confirmacion">Confirmar contraseña</label>
                <input
                  id="confirmacion"
                  className="login-input"
                  type="password"
                  autoComplete="new-password"
                  maxLength={128}
                  value={confirmacion}
                  onChange={(e) => setConfirmacion(e.target.value)}
                  placeholder="Repite la contraseña"
                  disabled={enviando}
                  required
                />
              </div>

              <label className="registro-terminos">
                <input
                  type="checkbox"
                  checked={aceptaTerminos}
                  onChange={(e) => setAceptaTerminos(e.target.checked)}
                  required
                />
                <span>
                  Acepto los{" "}
                  <Link href="/terminos" target="_blank">
                    términos y el tratamiento de mis datos personales
                  </Link>{" "}
                  para la gestión de mi plan.
                </span>
              </label>

              {error && <p role="alert" className="login-error">{error}</p>}

              <button type="submit" className="login-submit" disabled={enviando}>
                {enviando ? "Activando..." : "Activar mi cuenta"}
              </button>

              <button
                type="button"
                className="login-register"
                style={{ background: "none", border: 0, cursor: "pointer" }}
                onClick={() => {
                  setEtapa("correo");
                  setError("");
                }}
                disabled={enviando}
              >
                ¿No te llegó el código? Volver a enviarlo
              </button>
            </form>
          )}

          <p className="login-register">
            ¿No eres cliente del gimnasio? <Link href="/registro">Crear cuenta</Link>
          </p>
        </section>
      </div>
    </main>
  );
}
