<!-- README translation source: README.md sha256=06ab206dc3eb5a04401af148a7019dd0ed42b2c6283a5ca8ca2654b4c4e4748d -->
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
| **X, Threads** | Copia la imagen y abre una publicación con el texto ya escrito. Pega la imagen (en el móvil, mantén pulsado el cuadro de texto y toca Pegar) y publica. Con todas las tarjetas, X recibe un solo vídeo con música que las une o una sola imagen con todas ellas; Threads guarda vídeos o imágenes numerados para que los elijas juntos. |
| **Instagram** | Guarda las imágenes en tamaño de feed o de historia y copia el texto. |
| **Guardar** | Guarda esta tarjeta o todas. |
| **Globo** | Copia un enlace con el que cualquiera puede ver tus tarjetas. Sin cuenta, sin iniciar sesión y sin subir nada. |

La dirección de este repositorio aparece pequeña y tenue al pie del recibo, nunca en el texto de tu publicación. Si pediste a tu agente que publicara una página para ti, la publicación enlaza a esa página.

Si el navegador rechaza el portapapeles, las imágenes se guardan y los enlaces aparecen en un cuadro de texto para copiarlos a mano. Los enlaces son cortos, de menos de 500 caracteres, y los enlaces antiguos siguen abriéndose.

En el enlace de un amigo, pulsa **VS** para copiar su código y pégalo en tu propio resumen: saldrá un recibo con el duelo. Un código de duelo de esta versión necesita un resumen hecho también con esta versión.

## Qué cuenta

- **Solo los registros de este ordenador:** Pi, Claude Code, Codex, Antigravity, Kiro (una estimación), Gemini CLI, Qwen Code, Kimi, Amp, Droid, GitHub Copilot CLI, Grok Build, OpenClaw, Cline, Roo Code, Codebuff, OpenCode, Kilo, Goose, Hermes Agent y ZCode. Los agentes borran los registros antiguos, así que pueden faltar los primeros meses. Claude Code borra las transcripciones a los 30 días por defecto; los días anteriores salen de su propio resumen diario, con los tokens de caché repartidos por estimación. También se encuentran las carpetas de registros movidas con `CLAUDE_CONFIG_DIR`, `CODEX_HOME` o `PI_CODING_AGENT_DIR`. Claude Code con modelos de otras empresas, o con nombres de modelo de Bedrock o Vertex, también se cuenta.
- **Probado con registros reales:** Pi, Claude Code, Codex, Antigravity, Kiro, CSV de Cursor y Grok Build. Los demás se basan en formatos publicados y se probaron con registros inventados. Si un número te parece mal, abre un issue.
- **Reconocidos pero no contados:** Aider, Continue, Zed, Windsurf, Junie, Augment, Trae y Warp. Los registros que un Node antiguo no puede leer se nombran como no contados.
- **Cursor y Grok Bot** no guardan el uso en tu ordenador. Pide a tu agente que añada Cursor y te dirá qué CSV descargar.
- **Los tokens** incluyen las lecturas de caché, que a menudo superan el 90 % del total.
- **Modelos:** solo se nombran modelos públicos conocidos. Cualquier otro nombre, como el de un modelo propio de una empresa, queda oculto; sus tokens sí se cuentan.
- **El código** son tus propios commits de este año, sin archivos lock ni archivos generados. Para repositorios fuera de tu carpeta personal, díselo a tu agente (`--root <carpeta>`).
- **Año:** un año entero. En enero es el año pasado, salvo que no tenga nada.
- **El precio de API** es una estimación, no lo que pagaste. Los precios vienen de [models.dev](https://models.dev) (a 2026-12-28) y algunos de la página de precios de Anthropic; para Pi se usan los costes que el propio Pi registró. Los prompts largos que superan el límite de un modelo reciben el precio más alto. Las escrituras de caché de una hora y de 12 horas no se cobran más caras, así que la cifra puede quedar algo baja. La tarjeta aparece solo cuando al menos el 60 % de los tokens tiene precio.
- **En qué trabajaste y lo que más dijiste** solo leen las conversaciones de Pi, Claude Code y Codex.

## Privacidad

- El recuento se hace en tu ordenador. No se recogen datos de uso y no tenemos ningún servidor.
- Tus conversaciones solo se analizan si dices que sí. En ese caso, lo que escribiste se envía al modelo que ya usa tu agente. Antes se quitan los enlaces, los números, las direcciones postales, los mensajes sobre contraseñas y otros secretos y los nombres coreanos con tratamiento (님, 씨), pero pueden quedar otros nombres. Lo que tu agente leyó queda en su propio historial de sesiones.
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

Tu resumen se queda en `~/ai-recap-<año>/` y solo tú puedes leerlo. Borra esa carpeta si también quieres eliminarlo.

## Conviene saber

- Codex pide permiso para ejecutarse fuera de su sandbox, porque el comando escribe en tu carpeta personal y abre un archivo. No se sirve nada. Acéptalo o las tarjetas no podrán abrirse.
- Probado en macOS, Windows 11 y Debian 12.
- Las pruebas se ejecutan con `npm test`, y GitHub Actions las ejecuta en macOS, Windows y Linux.
- Para tener una página en tu propio GitHub Pages, pídeselo a tu agente. Usa tu inicio de sesión de [GitHub CLI](https://cli.github.com) (`gh auth login`) y te muestra qué se hará público antes de publicar.
- Para volver a ver el resumen, abre `~/ai-recap-<año>/recap.html`.
- Sin agente: `node scripts/recap.mjs`

## Licencia

Código: [MIT](LICENSE). Fuentes (solo una parte de los caracteres): Black Han Sans, Pretendard y Nanum Gothic Coding, con la SIL Open Font License 1.1. Los datos de precios y lo aprendido de otras herramientas están en [THIRD_PARTY.md](THIRD_PARTY.md).
