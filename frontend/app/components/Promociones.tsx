"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import styles from "./Promociones.module.css";

// Promociones publicadas desde Administración > Imágenes > Promociones.
// Al entrar al sitio se muestran en una ventana (una vez por visita) y
// quedan también en una sección del inicio.

type PromocionPublica = { id: number; categoria: string; orden: number };

const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001").replace(/\/+$/, "");
const WHATSAPP = "https://wa.me/56982985606?text=" +
  encodeURIComponent("Hola, quiero información de la promoción de Focus Power Fit.");
// Se guarda en la pestaña: al cerrar la ventana no vuelve a salir en esta visita.
const CLAVE_VISTA = "focus-promo-vista";

const urlImagen = (id: number) => `${API}/api/imagenes/${id}/archivo`;

function yaSeMostro() {
  try {
    return sessionStorage.getItem(CLAVE_VISTA) === "1";
  } catch {
    return false;
  }
}

function marcarMostrada() {
  try {
    sessionStorage.setItem(CLAVE_VISTA, "1");
  } catch {
    // Sin almacenamiento (modo privado estricto) la ventana se cierra igual.
  }
}

export default function Promociones() {
  const [promociones, setPromociones] = useState<PromocionPublica[]>([]);
  const [abierta, setAbierta] = useState(false);
  const [indice, setIndice] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function cargar() {
      try {
        const respuesta = await fetch(`${API}/api/imagenes/publicas?categoria=promo`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!respuesta.ok) return;
        const datos: unknown = await respuesta.json();
        if (controller.signal.aborted || !Array.isArray(datos)) return;

        const publicadas = datos.filter(
          (item): item is PromocionPublica =>
            typeof item === "object" &&
            item !== null &&
            typeof item.id === "number" &&
            item.categoria === "promo"
        );
        setPromociones(publicadas);
        if (publicadas.length > 0 && !yaSeMostro()) setAbierta(true);
      } catch {
        // Si el backend no está disponible, el inicio sigue funcionando.
      }
    }

    void cargar();
    return () => controller.abort();
  }, []);

  const cerrar = useCallback(() => {
    marcarMostrada();
    setAbierta(false);
  }, []);

  const total = promociones.length;
  const mover = useCallback(
    (paso: number) => setIndice((actual) => (actual + paso + total) % total),
    [total]
  );

  // Escape cierra, las flechas cambian de promoción y la página no se
  // desplaza detrás de la ventana.
  useEffect(() => {
    if (!abierta) return;

    const alTeclear = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") cerrar();
      if (evento.key === "ArrowRight" && total > 1) mover(1);
      if (evento.key === "ArrowLeft" && total > 1) mover(-1);
    };
    const desborde = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", alTeclear);

    return () => {
      document.body.style.overflow = desborde;
      window.removeEventListener("keydown", alTeclear);
    };
  }, [abierta, cerrar, mover, total]);

  if (total === 0) return null;

  const actual = promociones[Math.min(indice, total - 1)];

  return (
    <>
      {abierta && (
        <div className={styles.fondo} onClick={cerrar}>
          <div
            className={styles.ventana}
            role="dialog"
            aria-modal="true"
            aria-labelledby="promo-titulo"
            onClick={(evento) => evento.stopPropagation()}
          >
            <div className={styles.cabecera}>
              <p id="promo-titulo" className={styles.etiqueta}>
                <span className={styles.punto} aria-hidden="true" />
                Promoción especial
              </p>
              <button
                type="button"
                className={styles.cerrar}
                onClick={cerrar}
                aria-label="Cerrar promoción"
                autoFocus
              >
                ×
              </button>
            </div>

            <div className={styles.marco}>
              <Image
                key={actual.id}
                width={1080}
                height={1350}
                unoptimized
                src={urlImagen(actual.id)}
                alt={`Promoción ${indice + 1} de ${total} de Focus Power Fit`}
                className={styles.imagen}
              />

              {total > 1 && (
                <>
                  <button
                    type="button"
                    className={`${styles.flecha} ${styles.flechaIzquierda}`}
                    onClick={() => mover(-1)}
                    aria-label="Promoción anterior"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className={`${styles.flecha} ${styles.flechaDerecha}`}
                    onClick={() => mover(1)}
                    aria-label="Promoción siguiente"
                  >
                    ›
                  </button>
                </>
              )}
            </div>

            {total > 1 && (
              <div className={styles.puntos}>
                {promociones.map((promocion, posicion) => (
                  <button
                    key={promocion.id}
                    type="button"
                    className={posicion === indice ? styles.puntoActivo : styles.puntoInactivo}
                    onClick={() => setIndice(posicion)}
                    aria-label={`Ver promoción ${posicion + 1}`}
                    aria-current={posicion === indice}
                  />
                ))}
              </div>
            )}

            <div className={styles.acciones}>
              <a
                href={WHATSAPP}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.botonPrincipal}
                onClick={marcarMostrada}
              >
                Quiero esta promo
              </a>
              <button type="button" className={styles.botonSecundario} onClick={cerrar}>
                Entrar al sitio
              </button>
            </div>
          </div>
        </div>
      )}

      <section aria-labelledby="titulo-promociones" className={styles.seccion}>
        <div className={styles.contenedor}>
          <p className={styles.seccionEtiqueta}>FOCUS POWER FIT</p>
          <h2 id="titulo-promociones" className={styles.seccionTitulo}>
            PROMOCIONES <span>DESTACADAS</span>
          </h2>

          <div className={styles.grilla}>
            {promociones.map((promocion, posicion) => (
              <button
                key={promocion.id}
                type="button"
                className={styles.tarjeta}
                onClick={() => {
                  setIndice(posicion);
                  setAbierta(true);
                }}
                aria-label={`Ver promoción ${posicion + 1} en grande`}
              >
                <Image
                  width={1080}
                  height={1350}
                  unoptimized
                  src={urlImagen(promocion.id)}
                  alt={`Promoción ${posicion + 1} de Focus Power Fit`}
                  loading="lazy"
                  className={styles.tarjetaImagen}
                />
              </button>
            ))}
          </div>

          <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className={styles.seccionBoton}>
            Consultar por WhatsApp
          </a>
        </div>
      </section>
    </>
  );
}
