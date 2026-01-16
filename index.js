const { WebcastPushConnection } = require('tiktok-live-connector');

// Obtener el username desde los argumentos de línea de comandos
const username = process.argv[2];

if (!username) {
    console.error('Por favor, proporciona el nombre de usuario de TikTok como argumento. Ejemplo: node index.js tiktokuser');
    process.exit(1);
}

function connectToLive() {
    let tiktokLiveConnection = new WebcastPushConnection(username);

    tiktokLiveConnection.connect().then(state => {
        console.log(`Conectado a la sala ${state.roomId}`);
    }).catch(err => {
        console.error('Error al conectar:', err);
        // Intentar reconectar en 5 segundos
        setTimeout(connectToLive, 5000);
    });

    tiktokLiveConnection.on('chat', data => {
        console.log(`${data.uniqueId} (userId: ${data.userId}): ${data.comment}`);
    });

    tiktokLiveConnection.on('error', err => {
        console.error('Error en la conexión:', err);
        // Intentar reconectar en 5 segundos
        setTimeout(connectToLive, 5000);
    });

    tiktokLiveConnection.on('disconnected', () => {
        console.log('Desconectado. Intentando reconectar...');
        // Intentar reconectar inmediatamente
        setTimeout(connectToLive, 1000);
    });
}

connectToLive();