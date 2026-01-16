const { WebcastPushConnection } = require('tiktok-live-connector');
const say = require('say');

// Obtener el username desde los argumentos de línea de comandos
const username = process.argv[2];

if (!username) {
    console.error('Por favor, proporciona el nombre de usuario de TikTok como argumento.');
    console.error('Ejemplo: node tts-bot.js mrchoriker');
    process.exit(1);
}

// Cola de mensajes para evitar que se superpongan las voces
let messageQueue = [];
let isSpeaking = false;

// Configuración
const CONFIG = {
    voice: 'Paulina', // Voz en español para macOS (Paulina, Monica, Juan)
    speed: 1.0,       // Velocidad de lectura (1.0 = normal)
    readUsername: true, // Leer el nombre de usuario antes del comentario
    filterEmojis: true, // Filtrar emojis del texto
    maxLength: 200,     // Máximo de caracteres por comentario
};

// Función para limpiar el texto de emojis y caracteres especiales
function cleanText(text) {
    if (CONFIG.filterEmojis) {
        // Remover emojis y caracteres especiales Unicode
        text = text.replace(/[\u{1F600}-\u{1F64F}]/gu, ''); // Emoticons
        text = text.replace(/[\u{1F300}-\u{1F5FF}]/gu, ''); // Símbolos y pictogramas
        text = text.replace(/[\u{1F680}-\u{1F6FF}]/gu, ''); // Transporte y mapas
        text = text.replace(/[\u{1F1E0}-\u{1F1FF}]/gu, ''); // Banderas
        text = text.replace(/[\u{2600}-\u{26FF}]/gu, '');   // Símbolos misc
        text = text.replace(/[\u{2700}-\u{27BF}]/gu, '');   // Dingbats
        text = text.replace(/[\u{FE00}-\u{FE0F}]/gu, '');   // Variation selectors
        text = text.replace(/[\u{1F900}-\u{1F9FF}]/gu, ''); // Suplemento
        text = text.replace(/[\u{1FA00}-\u{1FA6F}]/gu, ''); // Chess symbols
        text = text.replace(/[\u{1FA70}-\u{1FAFF}]/gu, ''); // Símbolos extendidos
        text = text.replace(/𓃰/g, '');  // Caracteres egipcios
    }
    
    // Limpiar espacios múltiples
    text = text.replace(/\s+/g, ' ').trim();
    
    // Limitar longitud
    if (text.length > CONFIG.maxLength) {
        text = text.substring(0, CONFIG.maxLength) + '...';
    }
    
    return text;
}

// Función para procesar la cola de mensajes
function processQueue() {
    if (isSpeaking || messageQueue.length === 0) {
        return;
    }
    
    isSpeaking = true;
    const message = messageQueue.shift();
    
    say.speak(message, CONFIG.voice, CONFIG.speed, (err) => {
        if (err) {
            console.error('Error TTS:', err);
        }
        isSpeaking = false;
        processQueue(); // Procesar siguiente mensaje
    });
}

// Función para agregar mensaje a la cola
function speakMessage(username, comment) {
    const cleanComment = cleanText(comment);
    
    if (!cleanComment) {
        return; // No leer si el comentario queda vacío después de limpiar
    }
    
    let message;
    if (CONFIG.readUsername) {
        const cleanUsername = cleanText(username);
        message = `${cleanUsername} dice: ${cleanComment}`;
    } else {
        message = cleanComment;
    }
    
    messageQueue.push(message);
    processQueue();
}

// Conectar al live
console.log(`\n🎵 TikTok Live TTS Bot`);
console.log(`📺 Conectando al live de: ${username}\n`);

let tiktokLiveConnection = new WebcastPushConnection(username);

tiktokLiveConnection.connect().then(state => {
    console.log(`✅ Conectado a la sala ${state.roomId}`);
    console.log(`🔊 Los comentarios se leerán en voz alta...\n`);
    console.log(`─────────────────────────────────────────`);
    
    // Mensaje de bienvenida
    say.speak(`Conectado al live de ${username}. Los comentarios se leerán en voz alta.`, CONFIG.voice, CONFIG.speed);
    
}).catch(err => {
    console.error('❌ Error al conectar:', err.message);
    console.log('\n💡 Asegúrate de que el usuario esté en live.');
    process.exit(1);
});

// Escuchar comentarios
tiktokLiveConnection.on('chat', data => {
    console.log(`💬 ${data.uniqueId}: ${data.comment}`);
    speakMessage(data.uniqueId, data.comment);
});

// Escuchar regalos (opcional)
tiktokLiveConnection.on('gift', data => {
    if (data.giftType === 1 && data.repeatEnd) {
        // Regalo con racha terminada
        const message = `${data.uniqueId} envió ${data.repeatCount} ${data.giftName}`;
        console.log(`🎁 ${message}`);
        messageQueue.unshift(message); // Prioridad para regalos
        processQueue();
    }
});

// Escuchar likes
tiktokLiveConnection.on('like', data => {
    if (data.likeCount > 10) {
        console.log(`❤️ ${data.uniqueId} dio ${data.likeCount} likes`);
    }
});

// Escuchar nuevos seguidores
tiktokLiveConnection.on('follow', data => {
    const message = `Nuevo seguidor: ${data.uniqueId}`;
    console.log(`👤 ${message}`);
    messageQueue.unshift(message); // Prioridad
    processQueue();
});

// Escuchar shares
tiktokLiveConnection.on('share', data => {
    console.log(`📤 ${data.uniqueId} compartió el live`);
});

// Manejar desconexión
tiktokLiveConnection.on('disconnected', () => {
    console.log('\n⚠️ Desconectado del live');
    say.speak('Desconectado del live', CONFIG.voice, CONFIG.speed);
});

// Manejar errores
tiktokLiveConnection.on('error', err => {
    console.error('❌ Error:', err);
});

// Manejar cierre del proceso
process.on('SIGINT', () => {
    console.log('\n\n👋 Cerrando bot...');
    say.stop();
    process.exit(0);
});