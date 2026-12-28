<!-- README translation source: README.md sha256=981c635a33be9b5a7a7594ee16d6ecd8af5064328999556273f13197a2568dd8 -->
# ai-recap

<p>
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <strong>Español</strong>
</p>

**Tu año con agentes de programación, en tarjetas y con recibo.**

Una skill para Claude Code, Codex y Pi. Cuenta los registros que ya están en tu ordenador y, en un minuto más o menos, abre tu año en el navegador.

![Cinco tarjetas de ejemplo: tokens totales, trabajar en Halloween, líneas añadidas y borradas, mi tipo del año con retrato y un recibo](docs/hero.png)

<sub>Tarjetas de ejemplo con números inventados.</sub>

## Instalación

Necesitas [Node.js](https://nodejs.org) 22.15 o posterior. No hay que instalar nada más.

**Claude Code y Codex**

```bash
npx skills add AgwaB/ai-recap -g
```

**Pi**

```bash
pi install git:github.com/AgwaB/ai-recap
```

## Uso

| Agente | Escribe |
|---|---|
| Claude Code, Pi | `/ai-recap en español` |
| Codex | `$ai-recap en español` |

También puedes pedirlo sin más: «hazme mi resumen del año con IA».

1. Las tarjetas se abren en el navegador.
2. Te hace una sola pregunta: **¿Analizo tus conversaciones?** Elige *Un poco*, *Todo* o *No*. Si aceptas, se añaden dos tarjetas: a qué dedicaste más tiempo y qué dijiste más veces. Puede gastar muchos tokens.
3. Comparte con los botones que hay debajo de la tarjeta.

Responde en el idioma en que se lo pidas o, si no puede saberlo, en inglés. Las tarjetas solo existen en inglés y coreano: si lo pides en español, saldrán en inglés.

## Tarjetas

![Otras nueve tarjetas de ejemplo](docs/cards.png)

**Es muy difícil que dos personas reciban el mismo juego.** Tu propio año decide los colores, los dibujos y dónde va el texto. Estas son las mismas cuatro tarjetas para cuatro personas:

![Las mismas cuatro tarjetas para cuatro personas, con colores, gráficos y composiciones distintos](docs/looks.png)

También te toca uno de los catorce tipos, con un retrato propio y el número que lo explica. La altura de la camiseta muestra tu uso de enero a diciembre.

![Catorce tipos con retrato: Night Shift Lead, Night Owl, Early Bird, Lunch Skipper, Weekend Warrior, Deadline Sprinter, One-Model Loyalist, Model Sommelier, Model Hopper, Code Janitor, Code Factory, Repo Octopus, Prolific Author, Speed Reader](docs/types.png)

¿Trabajaste mucho en un día señalado? Tendrá su propia tarjeta: Año Nuevo, San Valentín, el Día de Pi, el April Fools' (1 de abril), Halloween, Acción de Gracias, Navidad o Nochevieja. Las tarjetas en coreano cambian Acción de Gracias por el Año Nuevo Lunar, el Día del Niño y Chuseok.

Si tus registros no dan para una tarjeta, esa tarjeta no aparece.

## Compartir

| Botón | Qué hace |
|---|---|
| **X, Threads** | Copia la imagen y abre una publicación con el texto ya escrito. Pega la imagen y publica. |
| **Instagram** | Guarda las imágenes en tamaño de feed o de historia y copia el texto. |
| **Guardar** | Guarda esta tarjeta o todas. |
| **Globo** | Copia un enlace con el que cualquiera puede ver tus tarjetas. Sin cuenta y sin subir nada. |

La dirección de este repositorio aparece pequeña y tenue al pie del recibo, nunca en el texto de tu publicación. Si publicaste el resumen en tu propia página de GitHub, la publicación enlaza a esa página.

En el enlace de un amigo, pulsa **VS** para copiar su código y pégalo en tu propio resumen: saldrá un recibo con el duelo.

## Qué cuenta

- **Solo los registros de este ordenador:** Claude Code, Codex CLI, Pi, Antigravity y Kiro (una estimación). Los agentes borran los registros antiguos, así que pueden faltar los primeros meses.
- **Cursor y Grok Bot** no guardan el uso en tu ordenador. Pide a tu agente que los añada y te dirá qué CSV descargar.
- **Los tokens** incluyen las lecturas de caché, que a menudo superan el 90 % del total.
- **El código** son tus propios commits de este año, sin archivos lock ni archivos generados.
- **El precio de API** es una cifra aproximada, no lo que pagaste.

## Privacidad

- El recuento se hace en tu ordenador. No se recogen datos de uso y no tenemos ningún servidor.
- Tus conversaciones solo se analizan si dices que sí. En ese caso, lo que escribiste se envía al modelo que ya usa tu agente. Antes se quitan los enlaces, los números y los mensajes sobre contraseñas y otros secretos, pero pueden quedar nombres escritos con palabras corrientes.
- Las tarjetas nunca muestran prompts, rutas de archivos, nombres de repositorios ni nombres de cuentas. Si aceptas el análisis, muestran tipos de trabajo, respuestas habituales como «continúa» y cantidades.
- El enlace para compartir lleva los números de tus tarjetas después del `#`, una parte que el navegador no envía al servidor. Quien tenga el enlace puede verlos, y un enlace ya compartido no se puede retirar. Las tarjetas sacadas de tus conversaciones no se incluyen.

## Actualizar o desinstalar

```bash
npx skills update ai-recap -g
npx skills remove ai-recap -g
```

```bash
pi update git:github.com/AgwaB/ai-recap
pi remove git:github.com/AgwaB/ai-recap
```

Tu resumen se queda en `~/ai-recap-<año>/`. Borra esa carpeta si también quieres eliminarlo.

## Conviene saber

- Codex pide permiso para ejecutarse fuera de su sandbox. Acéptalo o las tarjetas no podrán abrirse.
- Probado en macOS, Windows 11 y Debian 12. En Linux, al compartir todas las tarjetas en Threads se guardan como archivos en lugar de copiarse.
- Si has iniciado sesión en [GitHub CLI](https://cli.github.com), el botón del globo también permite publicar en tu propia página de GitHub Pages.
- Sin agente: `node scripts/recap.mjs`

## Licencia

Código: [MIT](LICENSE). Fuentes (solo una parte de los caracteres): Black Han Sans, Pretendard y Nanum Gothic Coding, con la SIL Open Font License 1.1.
