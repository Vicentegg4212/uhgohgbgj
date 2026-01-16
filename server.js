require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const path = require('path');
const { WebcastPushConnection } = require('tiktok-live-connector');

const app = express();
app.use(cookieParser());
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const CLIENT_KEY = process.env.TIKTOK_CLIENT_KEY;
const CLIENT_SECRET = process.env.TIKTOK_CLIENT_SECRET;
const REDIRECT_URI = process.env.REDIRECT_URI || `http://localhost:${PORT}/callback`;

// Almacenar tokens y conexiones de usuarios
let userTokens = {};
let liveConnections = {};

// Página principal
app.get('/', (req, res) => {
    const isLoggedIn = req.cookies.tiktok_user;
    
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>TikTok Live Bot</title>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    max-width: 800px;
                    margin: 0 auto;
                    padding: 20px;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    min-height: 100vh;
                    color: white;
                }
                .container {
                    background: rgba(255,255,255,0.95);
                    padding: 30px;
                    border-radius: 15px;
                    box-shadow: 0 10px 30px rgba(0,0,0,0.3);
                    color: #333;
                }
                h1 {
                    color: #fe2c55;
                    text-align: center;
                }
                .btn {
                    display: inline-block;
                    padding: 15px 30px;
                    background: #fe2c55;
                    color: white;
                    text-decoration: none;
                    border-radius: 8px;
                    font-size: 18px;
                    border: none;
                    cursor: pointer;
                    margin: 10px 0;
                }
                .btn:hover {
                    background: #e91e45;
                }
                .btn-secondary {
                    background: #25f4ee;
                    color: #333;
                }
                input[type="text"] {
                    width: 100%;
                    padding: 15px;
                    font-size: 16px;
                    border: 2px solid #ddd;
                    border-radius: 8px;
                    margin: 10px 0;
                    box-sizing: border-box;
                }
                #comments {
                    background: #f5f5f5;
                    padding: 20px;
                    border-radius: 8px;
                    max-height: 400px;
                    overflow-y: auto;
                    margin-top: 20px;
                }
                .comment {
                    padding: 10px;
                    border-bottom: 1px solid #ddd;
                }
                .username {
                    font-weight: bold;
                    color: #fe2c55;
                }
                .status {
                    padding: 10px;
                    border-radius: 5px;
                    margin: 10px 0;
                }
                .status.connected {
                    background: #d4edda;
                    color: #155724;
                }
                .status.disconnected {
                    background: #f8d7da;
                    color: #721c24;
                }
            </style>
        </head>
        <body>
            <div class="container">
                <h1>🎵 TikTok Live Bot</h1>
                ${isLoggedIn ? `
                    <p>✅ Conectado como: <strong>${isLoggedIn}</strong></p>
                    <div id="status" class="status disconnected">No conectado a ningún live</div>
                    
                    <h3>Conectar a un Live</h3>
                    <input type="text" id="username" placeholder="Username del streamer (ej: tiktokuser)">
                    <button class="btn" onclick="connectToLive()">Conectar al Live</button>
                    <button class="btn btn-secondary" onclick="disconnectFromLive()">Desconectar</button>
                    
                    <div id="comments">
                        <p>Los comentarios aparecerán aquí...</p>
                    </div>
                    
                    <br>
                    <a href="/logout" class="btn btn-secondary">Cerrar Sesión</a>
                    
                    <script>
                        let eventSource;
                        
                        function connectToLive() {
                            const username = document.getElementById('username').value;
                            if (!username) {
                                alert('Por favor ingresa un username');
                                return;
                            }
                            
                            fetch('/connect/' + username, { method: 'POST' })
                                .then(res => res.json())
                                .then(data => {
                                    if (data.success) {
                                        document.getElementById('status').className = 'status connected';
                                        document.getElementById('status').textContent = 'Conectado a: ' + username;
                                        document.getElementById('comments').innerHTML = '';
                                        
                                        // Escuchar comentarios
                                        if (eventSource) eventSource.close();
                                        eventSource = new EventSource('/stream/' + username);
                                        eventSource.onmessage = function(e) {
                                            const data = JSON.parse(e.data);
                                            const commentDiv = document.createElement('div');
                                            commentDiv.className = 'comment';
                                            commentDiv.innerHTML = '<span class="username">' + data.username + ':</span> ' + data.comment;
                                            document.getElementById('comments').prepend(commentDiv);
                                        };
                                    } else {
                                        alert('Error: ' + data.error);
                                    }
                                });
                        }
                        
                        function disconnectFromLive() {
                            fetch('/disconnect', { method: 'POST' })
                                .then(() => {
                                    document.getElementById('status').className = 'status disconnected';
                                    document.getElementById('status').textContent = 'Desconectado';
                                    if (eventSource) eventSource.close();
                                });
                        }
                    </script>
                ` : `
                    <p>Vincula tu cuenta de TikTok para comenzar a leer comentarios de lives.</p>
                    <a href="/oauth" class="btn">🔗 Conectar con TikTok</a>
                    
                    <h3>O ingresa manualmente:</h3>
                    <form action="/manual-login" method="GET">
                        <input type="text" name="username" placeholder="Tu username de TikTok" required>
                        <button type="submit" class="btn btn-secondary">Entrar sin OAuth</button>
                    </form>
                `}
            </div>
        </body>
        </html>
    `);
});

// Iniciar OAuth con TikTok
app.get('/oauth', (req, res) => {
    if (!CLIENT_KEY) {
        return res.send(`
            <h1>Error de Configuración</h1>
            <p>No se ha configurado TIKTOK_CLIENT_KEY en el archivo .env</p>
            <p>Por favor crea un archivo .env basándote en .env.example</p>
            <a href="/">Volver</a>
        `);
    }
    
    const csrfState = Math.random().toString(36).substring(2);
    res.cookie('csrfState', csrfState, { maxAge: 60000 });

    let url = 'https://www.tiktok.com/v2/auth/authorize/';
    url += `?client_key=${CLIENT_KEY}`;
    url += '&scope=user.info.basic';
    url += '&response_type=code';
    url += `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`;
    url += '&state=' + csrfState;

    res.redirect(url);
});

// Callback de OAuth
app.get('/callback', async (req, res) => {
    const { code, state, error, error_description } = req.query;
    
    if (error) {
        return res.send(`
            <h1>Error de Autenticación</h1>
            <p>${error_description || error}</p>
            <a href="/">Volver</a>
        `);
    }
    
    // Verificar CSRF
    if (state !== req.cookies.csrfState) {
        return res.status(403).send('Error de seguridad: Estado no válido');
    }
    
    try {
        // Obtener access token
        const tokenResponse = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
                client_key: CLIENT_KEY,
                client_secret: CLIENT_SECRET,
                code: code,
                grant_type: 'authorization_code',
                redirect_uri: REDIRECT_URI,
            }),
        });
        
        const tokenData = await tokenResponse.json();
        
        if (tokenData.error) {
            throw new Error(tokenData.error.message || 'Error al obtener token');
        }
        
        // Obtener info del usuario
        const userResponse = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,union_id,avatar_url,display_name', {
            headers: {
                'Authorization': `Bearer ${tokenData.access_token}`,
            },
        });
        
        const userData = await userResponse.json();
        const displayName = userData.data?.user?.display_name || 'Usuario TikTok';
        
        // Guardar token
        userTokens[displayName] = tokenData;
        
        res.cookie('tiktok_user', displayName, { maxAge: 86400000 }); // 24 horas
        res.redirect('/');
        
    } catch (error) {
        console.error('Error en callback:', error);
        res.send(`
            <h1>Error</h1>
            <p>${error.message}</p>
            <a href="/">Volver</a>
        `);
    }
});

// Login manual (sin OAuth)
app.get('/manual-login', (req, res) => {
    const { username } = req.query;
    if (username) {
        res.cookie('tiktok_user', username, { maxAge: 86400000 });
    }
    res.redirect('/');
});

// Logout
app.get('/logout', (req, res) => {
    const user = req.cookies.tiktok_user;
    if (user && liveConnections[user]) {
        liveConnections[user].disconnect();
        delete liveConnections[user];
    }
    res.clearCookie('tiktok_user');
    res.clearCookie('csrfState');
    res.redirect('/');
});

// Almacenar listeners de SSE por usuario
let sseClients = {};

// Conectar a un live
app.post('/connect/:streamer', async (req, res) => {
    const streamer = req.params.streamer;
    const user = req.cookies.tiktok_user || req.headers['x-user'];
    
    if (!user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    
    // Desconectar conexión anterior si existe
    if (liveConnections[user]) {
        try {
            liveConnections[user].disconnect();
        } catch (e) {}
    }
    
    try {
        const connection = new WebcastPushConnection(streamer);
        
        await connection.connect();
        
        liveConnections[user] = connection;

        console.log(`✅ ${user}: Conectado al live de ${streamer}`);
        
        connection.on('chat', (data) => {
            console.log(`💬 ${data.uniqueId}: ${data.comment}`);
            // Enviar a todos los clientes SSE de este usuario
            if (sseClients[user]) {
                sseClients[user].forEach(client => {
                    client.write(`data: ${JSON.stringify({
                        username: data.uniqueId,
                        comment: data.comment,
                        userId: data.userId
                    })}\n\n`);
                });
            }
        });
        
        connection.on('disconnected', () => {
            console.log(`${user}: Desconectado del live de ${streamer}`);
        });
        
        res.json({ success: true, message: `Conectado al live de ${streamer}` });
        
    } catch (error) {
        console.error('Error al conectar:', error);
        res.json({ success: false, error: error.message || 'No se pudo conectar. ¿El usuario está en live?' });
    }
});

// Stream de comentarios (SSE)
app.get('/stream/:streamer', (req, res) => {
    const user = req.cookies.tiktok_user;
    
    if (!user) {
        return res.status(401).send('No autenticado');
    }
    
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    
    // Agregar cliente a la lista
    if (!sseClients[user]) {
        sseClients[user] = [];
    }
    sseClients[user].push(res);
    
    // Limpiar cuando se desconecte
    req.on('close', () => {
        sseClients[user] = sseClients[user].filter(client => client !== res);
    });
});

// Desconectar del live
app.post('/disconnect', (req, res) => {
    const user = req.cookies.tiktok_user;
    
    if (user && liveConnections[user]) {
        liveConnections[user].disconnect();
        delete liveConnections[user];
    }
    
    res.json({ success: true });
});

app.listen(PORT, () => {
    console.log(`\n🎵 TikTok Live Bot corriendo en http://localhost:${PORT}`);
    console.log('\n📋 Instrucciones:');
    console.log('1. Abre http://localhost:' + PORT + ' en tu navegador');
    console.log('2. Inicia sesión con TikTok o usa el login manual');
    console.log('3. Ingresa el username del streamer y conéctate\n');
});