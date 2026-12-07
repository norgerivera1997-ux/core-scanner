// Core Logistic Scanner — idioma de la pantalla (Español / English).
// Solo traduce el TEXTO que se ve en la pantalla del teléfono; no cambia nada de cómo funciona el escáner.
// En español (lo normal) no hace nada. Con "🌐 English" traduce todo lo que la app escribe en pantalla,
// los avisos (alert/confirm) y la palabra hablada antes del micrófono. Se guarda en cada teléfono.
(function (root) {
  let lang = 'es'; try { lang = localStorage.getItem('cls_lang') === 'en' ? 'en' : 'es'; } catch (e) {}

  // ===== Textos fijos (exactos) =====
  const D = {
    // --- pantalla principal ---
    'Emparejar con la computadora': 'Pair with the computer',
    'Escribe el código que sale en la extensión de la PC': 'Type the code shown in the PC extension',
    'Ej: K7Q2M9XW4T': 'E.g.: K7Q2M9XW4T',
    'Guardar': 'Save',
    'PUBLICADO': 'PUBLISHED',
    'Último publicado': 'Last published',
    'Esperando el primer paquete publicado…': 'Waiting for the first published package…',
    '✅ Aviso de publicado: SÍ': '✅ Published alert: ON',
    '✅ Aviso de publicado: NO': '✅ Published alert: OFF',
    'Sale una palomita verde cuando la PC publica el paquete en Core Hub.': 'A green check shows up when the PC publishes the package in Core Hub.',
    'Linterna': 'Flashlight',
    '🌙 Modo 2 · Noche: SÍ': '🌙 Mode 2 · Night: ON',
    '🌙 Modo 2 · Noche: NO': '🌙 Mode 2 · Night: OFF',
    '◐ Modo 1 · Contraste: SÍ': '◐ Mode 1 · Contrast: ON',
    '◐ Modo 1 · Contraste: NO': '◐ Mode 1 · Contrast: OFF',
    'Blanco más blanco y negro más negro para que resalte la letra del label.': 'Whiter whites and blacker blacks so the label text stands out.',
    'Aclara la imagen con poca luz para leer la etiqueta sin la linterna (ahorra batería).': 'Brightens the image in low light to read the label without the flashlight (saves battery).',
    'Buscando código de barras…': 'Looking for the barcode…',
    '⚖️ PESO': '⚖️ WEIGHT',
    'Apunta la cámara al número de la báscula': 'Point the camera at the scale number',
    '⌨️ Escribir a mano': '⌨️ Type it manually',
    '🎤 Volver a escuchar': '🎤 Listen again',
    'Escanear etiqueta': 'Scan label',
    '⚡ Para que no te pida permiso cada vez': '⚡ So it doesn’t ask for permission every time',
    'El teléfono tiene': 'The phone has',
    'en "Preguntar". Déjalo en': 'set to "Ask". Set it to',
    'Permitir': 'Allow',
    'una sola vez:': 'just once:',
    'toca': 'tap',
    '(o el ícono de menú ☰) en la barra de dirección →': '(or the ☰ menu icon) in the address bar →',
    'Configuración del sitio web': 'Website Settings',
    '→ Cámara:': '→ Camera:',
    'y Micrófono:': 'and Microphone:',
    'Para todos los sitios:': 'For all websites:',
    'Ajustes → (Apps →) Safari → Cámara / Micrófono →': 'Settings → (Apps →) Safari → Camera / Microphone →',
    'toca el candado 🔒 junto a la dirección → Permisos → Cámara y Micrófono:': 'tap the lock 🔒 next to the address → Permissions → Camera and Microphone:',
    'Abre el escáner desde Safari/Chrome : si lo abres desde el ícono de la pantalla de inicio, el iPhone puede volver a preguntar.': 'Open the scanner from Safari/Chrome: if you open it from the home screen icon, the iPhone may ask again.',
    'Ya lo hice': 'Done',
    'No mostrar más': 'Don’t show again',
    'Cámara': 'Camera', 'Micrófono': 'Microphone', 'Cámara y Micrófono': 'Camera and Microphone',
    'Cliente (para buscar en Core Hub)': 'Customer (to search in Core Hub)',
    'Grupo (para la descripción)': 'Group (for the description)',
    'Qué trae el paquete (ej: Repuestos)': 'What the package contains (e.g.: Spare parts)',
    'No es FIS ni FT': 'Not FIS or FT',
    'Es FIS o FT (escribir descripción)': 'It’s FIS or FT (type a description)',
    'Dimensiones (Ocean)': 'Dimensions (Ocean)',
    'Largo': 'Length', 'Ancho': 'Width', 'Alto': 'Height',
    'Descripción (dictada en inglés)': 'Description (dictated in English)',
    'Ej: Furniture': 'E.g.: Furniture',
    'Peso (lbs)': 'Weight (lbs)',
    'Ej: 2.5': 'E.g.: 2.5',
    'Repetir': 'Redo',
    'Enviar a la PC': 'Send to PC',
    'Enviar': 'Send',
    '✎ Editar': '✎ Edit',
    'Emparejado con:': 'Paired with:',
    'cambiar': 'change',
    'clientes conocidos (': 'known customers (',
    '📤 fotos de báscula (': '📤 scale photos (',
    '🔎 Buscar paquetes perdidos': '🔎 Find lost packages',
    'Clientes conocidos': 'Known customers',
    'Un nombre por línea. La app los aprende sola cada vez que envías un nombre completo, y también puedes pegar aquí tu lista de clientes. Cuando la etiqueta se parece a uno de estos nombres, la app lo pone bien escrito aunque la foto salga borrosa.': 'One name per line. The app learns them on its own every time you send a full name, and you can also paste your customer list here. When the label looks like one of these names, the app writes it correctly even if the photo is blurry.',
    'Cerrar': 'Close',
    'Guardar lista': 'Save list',
    'O importa el archivo de clientes de Core Hub (.txt, un nombre por línea). Se suma a la lista y se queda solo en este teléfono.': 'Or import the Core Hub customer file (.txt, one name per line). It is added to the list and stays only on this phone.',
    'La lista de todos los clientes de Core Hub viene incorporada y se carga sola al emparejar con la PC.': 'The list of all Core Hub customers is built in and loads automatically when pairing with the PC.',
    'Si no carga sola, escribe aquí la clave de la lista:': 'If it doesn’t load on its own, type the list key here:',
    'Abrir lista': 'Open list',
    '— elegir —': '— choose —',
    // --- botones de modo ---
    '✈️ Aéreo': '✈️ Air',
    '🚢 Ocean': '🚢 Ocean',
    '🎤 Voz: SÍ': '🎤 Voice: ON',
    '🎤 Voz: NO': '🎤 Voice: OFF',
    'Ocean: etiqueta → di las 3 dimensiones → peso (del label o báscula) → di la descripción en inglés y "SUBMIT".': 'Ocean: label → say the 3 dimensions → weight (from the label or scale) → say the description in English and "SUBMIT".',
    'Voz: etiqueta → peso con la cámara → di la descripción en inglés y termina con "SUBMIT".': 'Voice: label → weight with the camera → say the description in English and finish with "SUBMIT".',
    '⚡ Automático: SÍ': '⚡ Automatic: ON',
    'Automático: NO': 'Automatic: OFF',
    'Si ve toda la etiqueta, lo lee de una vez; si no, junta el tracking y el nombre poco a poco. Luego abre solo el peso.': 'If it sees the whole label, it reads it all at once; if not, it collects the tracking and the name little by little. Then it opens the weight on its own.',
    'Junta los datos; toca Escanear cuando quieras.': 'Collects the data; tap Scan whenever you want.',
    '⚖️ Peso por báscula: SÍ': '⚖️ Weight from scale: ON',
    '⚖️ Peso por báscula: NO': '⚖️ Weight from scale: OFF',
    'Después de la etiqueta, apunta a la báscula: lee el peso y envía solo.': 'After the label, point at the scale: it reads the weight and sends on its own.',
    // --- lectura en vivo ---
    'Ya escaneado · pon el siguiente paquete': 'Already scanned · place the next package',
    '📦 Tracking: leyendo… muévete al código de barras': '📦 Tracking: reading… move to the barcode',
    '📦 Tracking: apunta al código de barras': '📦 Tracking: point at the barcode',
    'toca aquí para borrar y empezar de nuevo': 'tap here to clear and start over',
    // --- mensajes de estado ---
    'Revisa los datos y escribe el peso.': 'Check the data and enter the weight.',
    'Todo leído. Escribe el peso y toca Enviar.': 'All read. Enter the weight and tap Send.',
    'Primero se tiene que abrir la cámara.': 'The camera has to open first.',
    'Este teléfono no deja prender la linterna desde la página. Actualiza el iPhone (iOS) a la versión más nueva y vuelve a probar.': 'This phone doesn’t allow turning on the flashlight from the page. Update the iPhone (iOS) to the newest version and try again.',
    'Preparando el lector de texto…': 'Preparing the text reader…',
    'Listo. Si se ve toda la etiqueta, la lee de una vez; si no, pasa la cámara por el código de barras y luego por el nombre y los va juntando poco a poco.': 'Ready. If the whole label is visible, it reads it all at once; if not, pass the camera over the barcode and then the name, and it collects them little by little.',
    'Esa clave no abre la lista.': 'That key doesn’t open the list.',
    'Lista de clientes pendiente: abre la extensión en la PC (con la clave puesta) y vuelve a abrir esta página.': 'Customer list pending: open the extension on the PC (with the key entered) and reopen this page.',
    'Esa clave no abre la lista de clientes.': 'That key doesn’t open the customer list.',
    'El código tiene que tener al menos 8 letras o números': 'The code must have at least 8 letters or numbers',
    'Leyendo códigos de barras…': 'Reading barcodes…',
    'Leyendo nombre…': 'Reading name…',
    'Apunta a la báscula. Leyendo el nombre…': 'Point at the scale. Reading the name…',
    'Escribe el peso. Leyendo el nombre…': 'Enter the weight. Reading the name…',
    'Escribe el peso. Probando la etiqueta en otro ángulo…': 'Enter the weight. Trying the label at another angle…',
    'Escribe el peso. Leyendo el nombre otra vez con más detalle…': 'Enter the weight. Reading the name again in more detail…',
    'Escribe el peso. Buscando el tracking en la etiqueta amarilla…': 'Enter the weight. Looking for the tracking on the yellow label…',
    'Escribe el peso. Leyendo la foto sin contraste…': 'Enter the weight. Reading the photo without contrast…',
    'Escribe el peso. Buscando el tracking de lado…': 'Enter the weight. Looking for the tracking sideways…',
    'Pasa la cámara por el tracking y el nombre.': 'Pass the camera over the tracking and the name.',
    'Borrado. Empieza otra vez con el paquete.': 'Cleared. Start again with the package.',
    'Ocean: faltan las 3 dimensiones.': 'Ocean: the 3 dimensions are missing.',
    'Paquete FIS / FT: escribe la descripción antes de enviar.': 'FIS / FT package: type the description before sending.',
    'Falta el supplier, el tracking o el cliente.': 'The supplier, tracking or customer is missing.',
    'Escribe el peso.': 'Enter the weight.',
    'Enviado ✓ (sin grupo: la PC lo pone según el cliente)': 'Sent ✓ (no group: the PC sets it based on the customer)',
    'Enviado a la PC ✓': 'Sent to PC ✓',
    // --- báscula ---
    'Apunta a la pantalla de la báscula (pueden entrar todos los recuadros)': 'Point at the scale display (all the boxes can be in view)',
    'Buscando el número de la báscula…': 'Looking for the scale number…',
    'Apunta a la báscula o di el peso en inglés': 'Point at the scale or say the weight in English',
    'Buscando el peso… apunta a la pantalla de la báscula': 'Looking for the weight… point at the scale display',
    'Revisa el supplier y el tracking': 'Check the supplier and the tracking',
    'Revisa el tracking': 'Check the tracking',
    'Falta el nombre del cliente': 'The customer name is missing',
    'Confirma el nombre del cliente': 'Confirm the customer name',
    'Paquete FIS / FT: escribe la descripción': 'FIS / FT package: type the description',
    'Paquete FIS / FT: escribe lo que trae el paquete': 'FIS / FT package: type what the package contains',
    'Elige el grupo del paquete': 'Choose the package group',
    'Falta el peso': 'The weight is missing',
    'Ahora la descripción…': 'Now the description…',
    'Peso leído ✓': 'Weight read ✓',
    'Leyendo el nombre…': 'Reading the name…',
    'Peso leído. Esperando el nombre del cliente…': 'Weight read. Waiting for the customer name…',
    'Enviando… toca la pantalla para cancelar': 'Sending… tap the screen to cancel',
    'Enviando a la PC… (toca para cancelar)': 'Sending to PC… (tap to cancel)',
    'Envío cancelado. Revisa los datos y toca Enviar.': 'Sending canceled. Check the data and tap Send.',
    'Todavía no hay fotos de la báscula. Se guardan solas cuando la báscula no se lee bien.': 'There are no scale photos yet. They are saved automatically when the scale isn’t read correctly.',
    '¿Ya las mandaste? Si dices que sí, se borran del teléfono.': 'Did you already send them? If you say yes, they are deleted from the phone.',
    'Fotos de la báscula': 'Scale photos',
    // --- voz ---
    'Este navegador no tiene reconocimiento de voz. Usa Safari (iPhone) o Chrome (Android), o escribe a mano.': 'This browser doesn’t have speech recognition. Use Safari (iPhone) or Chrome (Android), or type it manually.',
    'El micrófono no tiene permiso. Toca "Volver a escuchar" y acepta el micrófono (iPhone: Ajustes › Safari › Micrófono › Permitir).': 'The microphone has no permission. Tap "Listen again" and allow the microphone (iPhone: Settings › Safari › Microphone › Allow).',
    '📏 DIMENSIONES': '📏 DIMENSIONS',
    'Di los 3 números en inglés. Ej: "16 by 40 by 56"': 'Say the 3 numbers in English. E.g.: "16 by 40 by 56"',
    'Escuché más de 3 números. Dilos otra vez: "16 by 40 by 56"': 'I heard more than 3 numbers. Say them again: "16 by 40 by 56"',
    '✓ DIMENSIONES HECHO': '✓ DIMENSIONS DONE',
    'Leyendo la etiqueta…': 'Reading the label…',
    '✓ PESO DEL LABEL': '✓ WEIGHT FROM LABEL',
    '🎤 DESCRIPCIÓN': '🎤 DESCRIPTION',
    'Dila en inglés y termina con "SUBMIT". "CLEAR" borra.': 'Say it in English and finish with "SUBMIT". "CLEAR" erases.',
    'No escuché la descripción. Dila otra vez y termina con "SUBMIT".': 'I didn’t hear the description. Say it again and finish with "SUBMIT".',
    'enviando a la PC…': 'sending to PC…',
    'Escribe las dimensiones, el peso y la descripción, y toca Enviar.': 'Enter the dimensions, the weight and the description, and tap Send.',
    'Escribe la descripción y toca Enviar.': 'Type the description and tap Send.',
    '📱 Micrófono del teléfono — capta más ruido. Conecta audífonos para mejor resultado.': '📱 Phone microphone — picks up more noise. Connect headphones for better results.',
    '🎧 Audífono conectado: la voz usará su micrófono.': '🎧 Headset connected: voice will use its microphone.',
    '📱 Se desconectó el audífono: ahora se usa el micrófono del teléfono (más ruido).': '📱 Headset disconnected: the phone microphone is used now (more noise).',
    // palabra hablada antes de abrir el micrófono
    'Peso': 'Weight', 'Dimensiones': 'Dimensions', 'Descripción': 'Description',
    // --- notas de la lectura de la etiqueta ---
    'Revisa el tracking de USPS': 'Check the USPS tracking',
    'Revisa que el tracking sea el TRK#': 'Check that the tracking is the TRK#',
    'Revisa el tracking de SwiftX': 'Check the SwiftX tracking',
    'Tracking leído del texto, revísalo': 'Tracking read from the text, check it',
    'Tracking leído del número largo, revísalo': 'Tracking read from the long number, check it',
    'Tracking de Veho leído del texto, revísalo': 'Veho tracking read from the text, check it',
    'El tracking no pasa la verificación (algún número salió mal): revísalo o acerca la cámara': 'The tracking fails its check digit (a number was misread): check it or move the camera closer',
    'Tracking de Amazon leído en 2 líneas, revísalo': 'Amazon tracking read across 2 lines, check it',
    'Tracking de Amazon incompleto: acerca la cámara a la etiqueta amarilla': 'Incomplete Amazon tracking: bring the camera closer to the yellow label',
    'No encontré el tracking de Veho (el código con letras y números junto al código de barras)': 'Couldn’t find the Veho tracking (the letters-and-numbers code next to the barcode)',
    'Waybill leído del texto, revísalo': 'Waybill read from the text, check it',
    'Hay varios números de DHL: revisa que sea el del Waybill': 'There are several DHL numbers: check that it is the Waybill one',
    'No encontré el Waybill': 'Couldn’t find the Waybill',
    'No encontré el tracking': 'Couldn’t find the tracking',
    'No reconocí el transportista': 'Didn’t recognize the carrier',
    'No encontré el nombre del cliente': 'Couldn’t find the customer name',
    'El nombre no se leyó claro: se busca una sola palabra, elige el cliente en la PC': 'The name wasn’t read clearly: searching for one word, choose the customer on the PC',
    // --- buscar paquetes perdidos ---
    'Buscar paquetes perdidos': 'Find lost packages',
    'Funciona solo en este teléfono: no se envía nada a la computadora.': 'Works only on this phone: nothing is sent to the computer.',
    '← Volver al escáner': '← Back to the scanner',
    'Trackings que buscas': 'Trackings you are looking for',
    'Escribe o pega los números de tracking, uno por línea.': 'Type or paste the tracking numbers, one per line.',
    'Borrar lista': 'Clear list',
    'Agregar': 'Add',
    'Agrega trackings y apunta a los paquetes': 'Add trackings and point at the packages',
    'Escanear paquete': 'Scan package',
    'Apunta la cámara al código de barras de cada paquete.': 'Point the camera at each package’s barcode.',
    'Verde': 'Green', '= está en tu lista.': '= it’s on your list.',
    'Rojo': 'Red', '= no está.': '= it’s not.',
    '¡ENCONTRADO!': 'FOUND!',
    '✓ ¡ENCONTRADO!': '✓ FOUND!',
    'Seguir buscando': 'Keep searching',
    'buscando': 'searching',
    'La lista está vacía.': 'The list is empty.',
    'Buscando… apunta a un código de barras': 'Searching… point at a barcode',
    '¿Borrar la lista de trackings?': 'Clear the tracking list?',
    '✗ No está en la lista': '✗ Not on the list',
    'Primero agrega los trackings que buscas.': 'First add the trackings you are looking for.',
    'Leyendo…': 'Reading…',
    'No leí ningún código de barras. Acércate y vuelve a tocar Escanear.': 'I didn’t read any barcode. Move closer and tap Scan again.'
  };

  // ===== Textos que cambian (con números, nombres, etc.) =====
  const P = [
    [/^👤 ¿(.*)\? acerca más al nombre((?: · \d+)?)$/, (m, n, s) => '👤 ' + n + '? move closer to the name' + s],
    [/^👤 Cliente: acerca la cámara al nombre((?: · \d+)?)$/, (m, s) => '👤 Customer: bring the camera closer to the name' + s],
    [/^(.*) \(revisar\)$/, (m, a) => a + ' (check)'],
    [/^No pude abrir la cámara: (.*)$/, (m, e) => 'Couldn’t open the camera: ' + e],
    [/^Lista de clientes incorporada \((.*)\)\.$/, (m, v) => 'Customer list built in (' + v + ').'],
    [/^Lista de clientes cargada: (.*) clientes\.$/, (m, n) => 'Customer list loaded: ' + n + ' customers.'],
    [/^No pude cargar la lista de clientes: (.*)$/, (m, e) => 'Couldn’t load the customer list: ' + e],
    [/^(.*) clientes guardados\. Pega aquí nombres para agregarlos\.$/, (m, n) => n + ' customers saved. Paste names here to add them.'],
    [/^Lista guardada: (.*) clientes\.$/, (m, n) => 'List saved: ' + n + ' customers.'],
    [/^Lista importada: (.*) clientes\.$/, (m, n) => 'List imported: ' + n + ' customers.'],
    [/^(\S+) lbs \(báscula (\S+)\)$/, (m, a, b) => a + ' lbs (scale ' + b + ')'],
    [/^No se pudo enviar: (.*)$/, (m, e) => 'Couldn’t send: ' + e],
    [/^Se envía (\S+) lbs \((\S+) redondea; báscula (\S+)\)$/, (m, a, g, b) => 'Sending ' + a + ' lbs (' + g + ' rounds up; scale ' + b + ')'],
    [/^Leyendo… (\S+) lbs \(confirmando (\d+)\/(\d+)\)$/, (m, w, a, b) => 'Reading… ' + w + ' lbs (confirming ' + a + '/' + b + ')'],
    [/^Peso de la báscula: (.+?)\. (.+) y toca Enviar\.$/, (m, w, why) => 'Scale weight: ' + w + '. ' + t(why) + ' and tap Send.'],
    [/^(.+) y toca Enviar\.$/, (m, why) => t(why) + ', then tap Send.'],
    [/^🎧 Micrófono: (.*) ✓$/, (m, l) => '🎧 Microphone: ' + (l === 'audífono' ? 'headset' : l) + ' ✓'],
    [/^Paquete (\S+): escribe lo que trae el paquete$/, (m, f) => f + ' package: type what the package contains'],
    [/^Paquete (\S+): escribe la descripción del paquete$/, (m, f) => f + ' package: type the package description'],
    [/^(.+) es de (Orion Services)$/, (m, a, b) => a + ' belongs to ' + b],
    [/^Grupo MS \(PBM\): si el cliente no sale en Core Hub, se usa (.*)$/, (m, c) => 'MS group (PBM): if the customer isn’t in Core Hub, ' + c + ' is used'],
    [/^Código leído: (.*)$/, (m, c) => 'Code read: ' + c],
    [/^Tracking leído: (.*)$/, (m, c) => 'Tracking read: ' + c]
  ];

  const has = Object.prototype.hasOwnProperty;
  function one(s) {
    if (has.call(D, s)) return D[s];
    for (const [re, f] of P) { const m = s.match(re); if (m) return f(...m); }
    return null;
  }
  // Traduce un texto (respeta los espacios del principio y del final). Sin traducción → igual.
  function t(s) {
    if (lang !== 'en' || !s) return s;
    const m = String(s).match(/^(\s*)([\s\S]*?)(\s*)$/), core = m[2];
    if (!core) return s;
    let out = has.call(D, core) ? D[core] : null;
    // mensajes unidos con " · ": se traduce cada parte
    if (out === null && core.includes(' · ')) {
      const parts = core.split(' · '), tp = parts.map(p => { const r = one(p); return r === null ? p : r; });
      if (tp.some((p, i) => p !== parts[i])) out = tp.join(' · ');
    }
    if (out === null) out = one(core);
    return out === null ? s : m[1] + out + m[3];
  }

  // ===== Aplicar a la pantalla =====
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1 };
  const ATTRS = ['placeholder', 'title'];
  const recT = new Map();   // nodo de texto → { es, en }
  const recA = new Map();   // elemento → { attr: { es, en } }
  function skipNode(p) { return !p || SKIP[p.nodeName] || (p.closest && p.closest('[data-noi18n]')); }
  function doText(n) {
    if (skipNode(n.parentNode)) return;
    const r = recT.get(n);
    if (r && n.data === r.en) return;
    const en = t(n.data);
    if (en !== n.data) { recT.set(n, { es: n.data, en }); n.data = en; }
    else if (r) recT.delete(n);
  }
  function doAttr(el, a) {
    if (!el.getAttribute || skipNode(el)) return;
    const v = el.getAttribute(a); if (!v) return;
    const o = recA.get(el) || {};
    if (o[a] && o[a].en === v) return;
    const en = t(v);
    if (en !== v) { o[a] = { es: v, en }; recA.set(el, o); el.setAttribute(a, en); }
  }
  function walk(node) {
    if (node.nodeType === 3) return doText(node);
    if (node.nodeType !== 1 || SKIP[node.nodeName]) return;
    for (const a of ATTRS) doAttr(node, a);
    for (const el of node.querySelectorAll('[placeholder],[title]')) for (const a of ATTRS) doAttr(el, a);
    const tw = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const list = []; while (tw.nextNode()) list.push(tw.currentNode);
    list.forEach(doText);
  }
  let titleEs = '';
  function applyAll() {
    document.documentElement.lang = lang;
    if (lang === 'en') {
      titleEs = titleEs || document.title;
      const tt = t(titleEs); if (tt !== document.title) document.title = tt;
      walk(document.body);
    } else {
      // volver a español: se pone otra vez el texto original
      for (const [n, r] of recT) if (n.data === r.en) n.data = r.es;
      for (const [el, o] of recA) for (const a in o) if (el.getAttribute(a) === o[a].en) el.setAttribute(a, o[a].es);
      recT.clear(); recA.clear();
      if (titleEs) document.title = titleEs;
    }
    drawBtn();
  }
  const obs = new MutationObserver(list => {
    if (lang !== 'en') return;
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttr(m.target, m.attributeName);
      else for (const n of m.addedNodes) walk(n);
    }
  });
  // limpia los textos que ya no están en pantalla
  setInterval(() => {
    for (const n of recT.keys()) if (!n.isConnected) recT.delete(n);
    for (const el of recA.keys()) if (!el.isConnected) recA.delete(el);
  }, 20000);

  // avisos del navegador (alert / confirm) también traducidos
  const oAlert = root.alert, oConfirm = root.confirm;
  root.alert = m => oAlert.call(root, t(String(m)));
  root.confirm = m => oConfirm.call(root, t(String(m)));

  // ===== Botón para cambiar el idioma (arriba a la derecha) =====
  let btn = null;
  function drawBtn() { if (btn) btn.textContent = lang === 'en' ? '🌐 Español' : '🌐 English'; }
  function setLang(l) {
    lang = l === 'en' ? 'en' : 'es';
    try { localStorage.setItem('cls_lang', lang); } catch (e) {}
    applyAll();
  }
  function init() {
    const h = document.querySelector('h1');
    if (h) {
      h.style.display = 'flex'; h.style.alignItems = 'center'; h.style.justifyContent = 'space-between'; h.style.gap = '8px';
      btn = document.createElement('button'); btn.type = 'button'; btn.setAttribute('data-noi18n', '');
      btn.style.cssText = 'width:auto;min-height:34px;margin:0;padding:6px 10px;font-size:13px;font-weight:700;border-radius:999px;background:#0c131a;border:1px solid #2c3b4a;color:#eef3f7;flex:none';
      btn.onclick = () => setLang(lang === 'en' ? 'es' : 'en');
      h.appendChild(btn);
    }
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    applyAll();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  root.CLSi18n = { t, lang: () => lang, setLang };
})(window);
