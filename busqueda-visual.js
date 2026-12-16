// ============================================================
//  MercadosCentral · Búsqueda por foto  (busqueda-visual.js)
// ------------------------------------------------------------
//  Agrega el ícono de cámara al buscador del inicio. El usuario
//  sube o toma una foto, una Edge Function de Supabase la analiza
//  con OpenAI (gpt-4o-mini) y prepara un resumen editable en el buscador.
//  Al confirmar, la búsqueda usa identidad y atributos del catálogo.
//
//  NO toca main.js: reutiliza el buscador de navegación (#mainSearchInput).
//
//  INSTALACIÓN:
//  1) Edita SUPABASE_URL y SUPABASE_ANON_KEY (Paso 3 del LEEME).
//  2) Sube este archivo a la raíz del sitio (junto a index.html).
//  3) Pega el snippet de snippet-index.html en tu index.html.
// ============================================================

(function () {
  "use strict";

  /* ----------------- CONFIGURACIÓN (EDITAR) ----------------- */
  // Panel de Supabase → Project Settings → API
  var SUPABASE_URL = "https://ldtomnicwnwituyensmn.supabase.co";      // <-- EDITA ESTO
  var SUPABASE_ANON_KEY = "sb_publishable_IhsU4XOQCR8R83oZEXhVAA_W_8v6Fik";                 // <-- EDITA ESTO (clave pública, es seguro)
  /* ----------------------------------------------------------- */

  // Endpoint web con sesión y cuota. Flutter conserva busqueda-visual.
  var FN_URL = SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/busqueda-visual-v2";
  var MAX_LADO_PX = 1024;   // la foto se reduce antes de enviarla
  var MAX_BYTES_IMAGEN = 15 * 1024 * 1024;
  var TIMEOUT_MS = 25000;
  var CALIDAD_JPEG = 0.8;

  /* ------------------- utilidades ------------------- */
  function $(id) { return document.getElementById(id); }

  function traducir(texto) {
    return window.mcI18n && typeof window.mcI18n.t === "function"
      ? window.mcI18n.t(texto)
      : texto;
  }

  function esperarElemento(id, maxMs) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function revisar() {
        var el = $(id);
        if (el) return resolve(el);
        if (Date.now() - t0 > (maxMs || 10000)) return resolve(null);
        setTimeout(revisar, 100);
      })();
    });
  }

  /* ------------------- avisos en pantalla ------------------- */
  function toast(msg, tipo) {
    var t = document.createElement("div");
    t.textContent = msg;
    t.setAttribute("role", tipo === "error" ? "alert" : "status");
    t.setAttribute("aria-live", tipo === "error" ? "assertive" : "polite");
    t.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);" +
      "background:" + (tipo === "error" ? "#c0392b" : "#222") + ";color:#fff;padding:10px 18px;" +
      "border-radius:24px;font-size:14px;z-index:99999;box-shadow:0 4px 14px rgba(0,0,0,.25);" +
      "max-width:90vw;text-align:center;font-family:inherit;";
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 4200);
  }

  function mostrarInvitacionLogin() {
    var t = document.createElement("div");
    t.setAttribute("role", "status");
    t.setAttribute("aria-live", "polite");
    t.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);" +
      "background:#222;color:#fff;padding:12px 18px;border-radius:16px;font-size:14px;" +
      "z-index:99999;box-shadow:0 4px 14px rgba(0,0,0,.25);max-width:90vw;" +
      "text-align:center;font-family:inherit;";
    t.appendChild(document.createTextNode(traducir("Inicia sesión para buscar con una foto.") + " "));
    var enlace = document.createElement("a");
    enlace.href = "login.html";
    enlace.textContent = traducir("Iniciar sesión");
    enlace.style.cssText = "color:#fff;font-weight:700;text-decoration:underline;";
    t.appendChild(enlace);
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 7000);
  }

  function leerSesion(signal) {
    if (signal.aborted) {
      return Promise.reject(new Error("VISUAL_SEARCH_ABORTED"));
    }
    var cliente = window.supabase;
    if (!cliente || !cliente.auth || typeof cliente.auth.getSession !== "function") {
      var pendiente = new Error("La sesión todavía se está inicializando.");
      pendiente.code = "SESSION_NOT_READY";
      return Promise.reject(pendiente);
    }
    return new Promise(function (resolve, reject) {
      var terminado = false;
      function finalizar(callback, resultado) {
        if (terminado) return;
        terminado = true;
        signal.removeEventListener("abort", cancelar);
        callback(resultado);
      }
      function cancelar() {
        var error = new Error("Búsqueda por foto cancelada.");
        error.code = "VISUAL_SEARCH_ABORTED";
        finalizar(reject, error);
      }

      signal.addEventListener("abort", cancelar, { once: true });
      if (signal.aborted) {
        cancelar();
        return;
      }

      Promise.resolve()
        .then(function () {
          if (signal.aborted) throw new Error("VISUAL_SEARCH_ABORTED");
          return cliente.auth.getSession();
        })
        .then(function (resultado) {
          if (signal.aborted) return;
          if (resultado.error) {
            var error = new Error("No se pudo comprobar la sesión. Intenta de nuevo.");
            error.code = "SESSION_ERROR";
            finalizar(reject, error);
            return;
          }
          var token = resultado.data && resultado.data.session
            ? resultado.data.session.access_token
            : "";
          finalizar(resolve, typeof token === "string" ? token : "");
        })
        .catch(function () {
          if (signal.aborted) return;
          var error = new Error("No se pudo comprobar la sesión. Intenta de nuevo.");
          error.code = "SESSION_ERROR";
          finalizar(reject, error);
        });
    });
  }

  function overlay(mostrar, onCancel) {
    var existente = $("bv-overlay");
    if (!mostrar) {
      if (existente) existente.remove();
      var focoAnterior = overlay.focoAnterior;
      overlay.focoAnterior = null;
      if (focoAnterior && document.contains(focoAnterior)) focoAnterior.focus();
      return;
    }
    if (existente) return;
    overlay.focoAnterior = document.activeElement;
    var o = document.createElement("div");
    o.id = "bv-overlay";
    o.setAttribute("role", "dialog");
    o.setAttribute("aria-modal", "true");
    o.setAttribute("aria-label", "Analizando tu foto");
    o.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99998;" +
      "display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;" +
      "color:#fff;font-size:16px;font-family:inherit;";
    o.innerHTML =
      '<div style="width:46px;height:46px;border:4px solid rgba(255,255,255,.3);' +
      'border-top-color:#fff;border-radius:50%;animation:bv_giro 1s linear infinite"></div>' +
      '<div>Analizando tu foto\u2026</div>' +
      '<button type="button" id="bv-cancelar" style="padding:8px 16px;border:1px solid #fff;' +
      'border-radius:18px;background:transparent;color:#fff;cursor:pointer;font:inherit">Cancelar</button>' +
      "<style>@keyframes bv_giro{to{transform:rotate(360deg)}}</style>";
    document.body.appendChild(o);
    var cancelar = o.querySelector("#bv-cancelar");
    cancelar.addEventListener("click", onCancel);
    o.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      } else if (event.key === "Tab") {
        event.preventDefault();
        cancelar.focus();
      }
    });
    cancelar.focus();
  }
  overlay.focoAnterior = null;

  function mostrarConfirmacion(input, mensaje) {
    var existente = $("bv-confirmacion");
    if (existente) existente.remove();
    var sugerencias = $("search-suggest");
    if (sugerencias) sugerencias.classList.remove("open");
    var host = input.closest(".nav-search") || input.parentElement;
    if (!host) return;

    var estado = document.createElement("div");
    estado.id = "bv-confirmacion";
    estado.setAttribute("role", "status");
    estado.setAttribute("aria-live", "polite");
    estado.setAttribute("aria-atomic", "true");
    estado.textContent = mensaje;
    estado.style.cssText = "position:absolute;top:calc(100% + 8px);left:0;right:0;" +
      "z-index:2001;background:#fff;border:1px solid #d8e0e8;border-radius:12px;" +
      "box-shadow:0 4px 14px rgba(0,0,0,.14);padding:12px 14px;color:#263238;" +
      "font-size:13px;line-height:1.45;";
    host.appendChild(estado);
  }

  /* ---------- imagen del usuario -> data URL comprimida ---------- */
  function comprimir(file, signal) {
    return new Promise(function (resolve, reject) {
      if (signal.aborted) {
        reject(new Error("Búsqueda por foto cancelada."));
        return;
      }
      if (!/^image\//.test(file.type)) {
        return reject(new Error("Ese archivo no es una imagen."));
      }
      if (file.size > MAX_BYTES_IMAGEN) {
        return reject(new Error("La imagen es muy grande. Elige una de hasta 15 MB."));
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      var terminado = false;
      function finalizar(callback, resultado) {
        if (terminado) return;
        terminado = true;
        signal.removeEventListener("abort", cancelar);
        URL.revokeObjectURL(url);
        callback(resultado);
      }
      function cancelar() {
        finalizar(reject, new Error("Búsqueda por foto cancelada."));
      }
      signal.addEventListener("abort", cancelar, { once: true });
      if (signal.aborted) {
        cancelar();
        return;
      }
      img.onload = function () {
        if (signal.aborted) return;
        if (!img.naturalWidth || !img.naturalHeight) {
          return finalizar(reject, new Error("No pude leer la imagen. Prueba con otra."));
        }
        var escala = Math.min(1, MAX_LADO_PX / Math.max(img.width, img.height));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * escala));
        c.height = Math.max(1, Math.round(img.height * escala));
        var contexto = c.getContext("2d");
        if (!contexto) {
          return finalizar(reject, new Error("No pude preparar la imagen. Prueba con otra."));
        }
        try {
          contexto.drawImage(img, 0, 0, c.width, c.height);
          finalizar(resolve, c.toDataURL("image/jpeg", CALIDAD_JPEG));
        } catch (_e) {
          finalizar(reject, new Error("No pude preparar la imagen. Prueba con otra."));
        }
      };
      img.onerror = function () {
        finalizar(reject, new Error("No pude leer la imagen. Prueba con otra."));
      };
      img.src = url;
    });
  }

  /* ------------- llamada a la Edge Function de Supabase ------------- */
  function analizarFoto(dataUrl, signal, accessToken) {
    if (signal.aborted) return Promise.reject(new Error("Búsqueda por foto cancelada."));
    var cabeceras = { "Content-Type": "application/json" };
    if (SUPABASE_ANON_KEY && SUPABASE_ANON_KEY.indexOf("TU_") !== 0) {
      cabeceras.apikey = SUPABASE_ANON_KEY;
    }
    cabeceras.Authorization = "Bearer " + accessToken;

    return fetch(FN_URL, {
      method: "POST",
      headers: cabeceras,
      body: JSON.stringify({ imagen: dataUrl }),
      signal: signal
    })
      .then(function (r) {
        return r.json().catch(function () {
          throw new Error("Respuesta inválida del servidor. Revisa la Edge Function.");
        }).then(function (data) {
          if (r.status === 401) {
            var error = new Error((data && data.error) || "Inicia sesión para buscar con una foto.");
            error.status = 401;
            throw error;
          }
          if (!r.ok || !data || !data.ok) {
            throw new Error((data && data.error) || "No se pudo analizar la foto.");
          }
          return data;
        });
      });
  }

  /* ------------- aplicar el resultado al buscador ------------- */
  function aplicarResultado(res) {
    var input = $("mainSearchInput");
    if (!input) return;
    var confianzaValida = ["alta", "media", "baja"].indexOf(res.nivel_confianza) !== -1;
    var nivelConfianza = confianzaValida ? res.nivel_confianza : "baja";

    input.value = res.texto_busqueda || res.tipo_producto || "";

    window.mcVisualSearch = {
      texto_busqueda: input.value,
      tipo_producto: res.tipo_producto || res.texto_busqueda || "",
      marca: res.marca || "",
      modelo: res.modelo || "",
      categoria: res.categoria || "",
      nivel_confianza: nivelConfianza
    };

    var identificacion = [res.marca, res.modelo].filter(Boolean).join(" ");
    if (!identificacion) identificacion = res.tipo_producto || "producto";
    var prefijo = nivelConfianza === "baja" ? "Posible identificación" : "Identifiqué";
    mostrarConfirmacion(
      input,
      prefijo + ': ' + identificacion + '. Revisa o edita el texto y pulsa Buscar; no necesitas escribir si está bien.'
    );
  }

  /* ------------- cámara dentro del buscador ------------- */
  function inyectarBoton(input) {
    var campo = input.closest(".search-field") || input.parentElement;
    if (!campo || $("btn-camara-bv")) return;
    var estadoSesion = "uninitialized";
    var clienteAuth = null;
    var suscripcionAuth = null;
    var generacionAuth = 0;
    var revisionSesion = 0;

    function aplicarSesion(session) {
      revisionSesion++;
      estadoSesion = session && typeof session.access_token === "string" &&
        session.access_token.length > 0
        ? "authenticated"
        : "guest";
    }

    function enlazarClienteAuth() {
      var cliente = window.supabase;
      if (!cliente || !cliente.auth || typeof cliente.auth.getSession !== "function") {
        if (!clienteAuth) estadoSesion = "uninitialized";
        return false;
      }
      if (cliente === clienteAuth) return true;

      if (suscripcionAuth && typeof suscripcionAuth.unsubscribe === "function") {
        suscripcionAuth.unsubscribe();
      }
      clienteAuth = cliente;
      estadoSesion = "checking";
      revisionSesion = 0;
      var estaGeneracion = ++generacionAuth;
      var revisionInicial = revisionSesion;

      if (typeof cliente.auth.onAuthStateChange === "function") {
        try {
          var registro = cliente.auth.onAuthStateChange(function (_event, session) {
            if (clienteAuth === cliente && generacionAuth === estaGeneracion) {
              aplicarSesion(session);
            }
          });
          suscripcionAuth = registro && registro.data && registro.data.subscription;
        } catch (_error) {
          estadoSesion = "error";
        }
      }

      Promise.resolve()
        .then(function () { return cliente.auth.getSession(); })
        .then(function (resultado) {
          if (clienteAuth !== cliente || generacionAuth !== estaGeneracion) return;
          if (revisionSesion !== revisionInicial) return;
          if (resultado.error) {
            estadoSesion = "error";
            return;
          }
          aplicarSesion(resultado.data && resultado.data.session);
        })
        .catch(function () {
          if (clienteAuth === cliente && generacionAuth === estaGeneracion) {
            estadoSesion = "error";
          }
        });
      return true;
    }

    enlazarClienteAuth();
    window.addEventListener("mc:supabase-ready", enlazarClienteAuth);
    input.addEventListener("input", function () {
      var confirmacion = $("bv-confirmacion");
      if (confirmacion) confirmacion.remove();
    });

    // Espacio para el ícono a la derecha del campo de texto.
    if (getComputedStyle(campo).position === "static") campo.style.position = "relative";
    input.style.paddingRight = "54px";

    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btn-camara-bv";
    btn.title = "Buscar con una foto";
    btn.setAttribute("aria-label", "Buscar con una foto");
    btn.innerHTML = '<i class="fas fa-camera" aria-hidden="true"></i>';
    btn.style.cssText = "position:absolute;right:12px;top:50%;transform:translateY(-50%);" +
      "width:44px;height:44px;border:none;background:transparent;color:#8a8a8a;cursor:pointer;" +
      "font-size:18px;padding:0;line-height:44px;z-index:5;";
    btn.addEventListener("mouseenter", function () { btn.style.color = "#222"; });
    btn.addEventListener("mouseleave", function () { btn.style.color = "#8a8a8a"; });
    btn.addEventListener("click", function () {
      if (btn.disabled) return;
      enlazarClienteAuth();
      if (estadoSesion === "uninitialized") {
        toast(traducir("La sesión todavía se está inicializando. Intenta de nuevo."), "info");
        return;
      }
      if (estadoSesion === "checking") {
        toast(traducir("Comprobando tu sesión. Intenta de nuevo en un momento."), "info");
        return;
      }
      if (estadoSesion === "guest") {
        mostrarInvitacionLogin();
        return;
      }
      if (estadoSesion === "error") {
        toast(traducir("No se pudo comprobar la sesión. Intenta de nuevo."), "error");
        return;
      }
      var f = $("bv-file");
      if (f) f.click();
    });

    var file = document.createElement("input");
    file.type = "file";
    file.id = "bv-file";
    file.accept = "image/*";
    file.style.display = "none";
    // Sin atributo capture: en el celular el usuario ELIGE entre cámara o galería.
    file.addEventListener("change", function () {
      var f = file.files && file.files[0];
      file.value = "";
      if (!f) return;

      if (btn.disabled) return;

      var controlador = new AbortController();
      var motivoCancelacion = "";
      var temporizador;
      btn.disabled = true;
      overlay(true, function () {
        motivoCancelacion = "cancelled";
        controlador.abort();
        overlay(false);
      });
      temporizador = setTimeout(function () {
        motivoCancelacion = "timeout";
        controlador.abort();
      }, TIMEOUT_MS);
      comprimir(f, controlador.signal)
        .then(function (dataUrl) {
          return leerSesion(controlador.signal).then(function (accessToken) {
            if (!accessToken) {
              estadoSesion = "guest";
              mostrarInvitacionLogin();
              throw new Error("VISUAL_SEARCH_AUTH_REQUIRED");
            }
            estadoSesion = "authenticated";
            return analizarFoto(dataUrl, controlador.signal, accessToken);
          });
        })
        .then(function (res) {
          clearTimeout(temporizador);
          overlay(false);
          aplicarResultado(res);
        })
        .catch(function (err) {
          clearTimeout(temporizador);
          overlay(false);
          if (motivoCancelacion === "cancelled") {
            toast("Búsqueda por foto cancelada.", "info");
          } else if (motivoCancelacion === "timeout") {
            toast(traducir("El análisis tardó demasiado. Intenta de nuevo."), "error");
          } else if (err.status === 401) {
            estadoSesion = "guest";
            mostrarInvitacionLogin();
          } else if (err.code === "SESSION_NOT_READY") {
            estadoSesion = "uninitialized";
            toast(traducir("La sesión todavía se está inicializando. Intenta de nuevo."), "info");
          } else if (err.code === "SESSION_ERROR") {
            estadoSesion = "error";
            toast(traducir("No se pudo comprobar la sesión. Intenta de nuevo."), "error");
          } else if (err.code === "VISUAL_SEARCH_ABORTED") {
            if (motivoCancelacion !== "cancelled" && motivoCancelacion !== "timeout") {
              toast(traducir("Búsqueda por foto cancelada."), "info");
            }
          } else if (err.message !== "VISUAL_SEARCH_AUTH_REQUIRED") {
            toast(traducir(err.message || "No se pudo analizar la foto."), "error");
          }
        })
        .finally(function () {
          btn.disabled = false;
          if (document.activeElement === document.body) btn.focus();
        });
    });

    campo.appendChild(btn);
    campo.appendChild(file);
  }

  /* ------------------- arranque ------------------- */
  function iniciar() {
    // El buscador puede tardar (navbar/main.js cargan dinámicos): esperamos hasta 15 s.
    esperarElemento("mainSearchInput", 15000).then(function (input) {
      if (input) inyectarBoton(input);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
  } else {
    iniciar();
  }
})();
