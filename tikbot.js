const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { WebcastPushConnection } = require('tiktok-live-connector');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: "*" }
});

const PORT = process.env.PORT || 8080;

// Estado global sincronizado para TODOS los clientes
let currentConnection = null;
let isConnected = false;
let currentStreamer = '';
let streamerInfo = null;
let roomInfo = null;

// Estadísticas globales sincronizadas
let globalStats = {
    viewers: 0,
    comments: 0,
    likes: 0,
    diamonds: 0,
    followers: 0,
    shares: 0
};

// Historial de comentarios para nuevos clientes
let commentsHistory = [];
let eventsHistory = [];

// Página principal
app.get('/', (req, res) => {
    res.send(`
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>TikBot - Lector de Comentarios</title>
    <script src="/socket.io/socket.io.js"></script>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%);
            min-height: 100vh;
            color: white;
        }
        .header {
            background: rgba(0,0,0,0.4);
            padding: 15px 20px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #fe2c55;
            position: sticky;
            top: 0;
            z-index: 100;
        }
        .logo {
            font-size: 24px;
            font-weight: bold;
            color: #fe2c55;
        }
        .status {
            padding: 8px 16px;
            border-radius: 20px;
            font-size: 14px;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .status .dot {
            width: 10px;
            height: 10px;
            border-radius: 50%;
            animation: pulse 2s infinite;
        }
        @keyframes pulse {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.5; }
        }
        .status.connected { background: #28a745; }
        .status.connected .dot { background: #90EE90; }
        .status.disconnected { background: #dc3545; }
        .status.disconnected .dot { background: #ff6b6b; }
        .status.connecting { background: #ffc107; color: #000; }
        .status.connecting .dot { background: #fff; }
        
        .container {
            max-width: 1400px;
            margin: 0 auto;
            padding: 20px;
        }
        
        .connect-section {
            background: rgba(255,255,255,0.1);
            padding: 20px;
            border-radius: 15px;
            margin-bottom: 20px;
            backdrop-filter: blur(10px);
        }
        .connect-section h2 { margin-bottom: 15px; display: flex; align-items: center; gap: 10px; }
        .input-group {
            display: flex;
            gap: 10px;
            flex-wrap: wrap;
        }
        input[type="text"] {
            flex: 1;
            min-width: 200px;
            padding: 15px;
            font-size: 16px;
            border: none;
            border-radius: 10px;
            background: rgba(255,255,255,0.9);
            color: #333;
        }
        .btn {
            padding: 15px 30px;
            font-size: 16px;
            border: none;
            border-radius: 10px;
            cursor: pointer;
            font-weight: bold;
            transition: all 0.3s;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .btn:hover { transform: scale(1.05); box-shadow: 0 5px 20px rgba(0,0,0,0.3); }
        .btn:active { transform: scale(0.98); }
        .btn-primary { background: linear-gradient(135deg, #fe2c55, #ff6b6b); color: white; }
        .btn-secondary { background: linear-gradient(135deg, #25f4ee, #00d9ff); color: #333; }
        .btn-danger { background: linear-gradient(135deg, #dc3545, #ff6b6b); color: white; }
        
        /* Streamer Profile Section */
        .streamer-profile {
            background: rgba(255,255,255,0.1);
            border-radius: 20px;
            padding: 25px;
            margin-bottom: 20px;
            display: none;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255,255,255,0.1);
        }
        .streamer-profile.visible { display: block; animation: fadeIn 0.5s ease; }
        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(-20px); }
            to { opacity: 1; transform: translateY(0); }
        }
        .profile-header {
            display: flex;
            gap: 20px;
            align-items: center;
            margin-bottom: 20px;
            flex-wrap: wrap;
        }
        .profile-avatar {
            width: 100px;
            height: 100px;
            border-radius: 50%;
            border: 4px solid #fe2c55;
            object-fit: cover;
            background: linear-gradient(135deg, #fe2c55, #25f4ee);
        }
        .profile-info { flex: 1; min-width: 200px; }
        .profile-name {
            font-size: 28px;
            font-weight: bold;
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .profile-name .verified {
            background: #25f4ee;
            color: #000;
            padding: 2px 8px;
            border-radius: 10px;
            font-size: 12px;
        }
        .profile-username {
            color: #25f4ee;
            font-size: 16px;
            margin-top: 5px;
        }
        .profile-bio {
            margin-top: 10px;
            opacity: 0.8;
            font-size: 14px;
        }
        .live-badge {
            background: linear-gradient(135deg, #fe2c55, #ff0050);
            padding: 8px 20px;
            border-radius: 20px;
            font-weight: bold;
            animation: livePulse 1.5s infinite;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        @keyframes livePulse {
            0%, 100% { box-shadow: 0 0 0 0 rgba(254, 44, 85, 0.7); }
            50% { box-shadow: 0 0 0 10px rgba(254, 44, 85, 0); }
        }
        .live-badge .dot {
            width: 8px;
            height: 8px;
            background: white;
            border-radius: 50%;
        }
        
        .profile-stats {
            display: flex;
            gap: 30px;
            flex-wrap: wrap;
            margin-top: 15px;
            padding-top: 15px;
            border-top: 1px solid rgba(255,255,255,0.2);
        }
        .profile-stat {
            text-align: center;
        }
        .profile-stat .value {
            font-size: 24px;
            font-weight: bold;
            color: #25f4ee;
        }
        .profile-stat .label {
            font-size: 12px;
            opacity: 0.7;
        }
        
        /* Live Stats Grid */
        .stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
            gap: 15px;
            margin-bottom: 20px;
        }
        .stat-card {
            background: rgba(255,255,255,0.1);
            padding: 20px;
            border-radius: 15px;
            text-align: center;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255,255,255,0.1);
            transition: transform 0.3s;
        }
        .stat-card:hover { transform: translateY(-5px); }
        .stat-card .icon { font-size: 30px; margin-bottom: 10px; }
        .stat-card .value { 
            font-size: 28px; 
            font-weight: bold; 
            color: #25f4ee;
            transition: all 0.3s;
        }
        .stat-card .value.updated {
            transform: scale(1.2);
            color: #fe2c55;
        }
        .stat-card .label { font-size: 12px; opacity: 0.7; margin-top: 5px; }
        
        /* Main Content Layout */
        .main-content {
            display: grid;
            grid-template-columns: 1fr 380px;
            gap: 20px;
        }
        @media (max-width: 1000px) {
            .main-content { grid-template-columns: 1fr; }
        }
        
        /* Comments Section */
        .comments-section {
            background: rgba(255,255,255,0.1);
            border-radius: 15px;
            overflow: hidden;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255,255,255,0.1);
        }
        .section-header {
            background: rgba(0,0,0,0.3);
            padding: 15px 20px;
            font-weight: bold;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .comments-list {
            height: 500px;
            overflow-y: auto;
            padding: 10px;
        }
        .comments-list::-webkit-scrollbar { width: 8px; }
        .comments-list::-webkit-scrollbar-track { background: rgba(0,0,0,0.2); }
        .comments-list::-webkit-scrollbar-thumb { background: #fe2c55; border-radius: 4px; }
        
        .comment {
            display: flex;
            align-items: flex-start;
            gap: 12px;
            padding: 12px;
            border-radius: 12px;
            margin-bottom: 8px;
            background: rgba(255,255,255,0.05);
            animation: slideIn 0.3s ease;
            transition: background 0.3s;
        }
        .comment:hover { background: rgba(255,255,255,0.1); }
        @keyframes slideIn {
            from { opacity: 0; transform: translateX(-20px); }
            to { opacity: 1; transform: translateX(0); }
        }
        .comment.gift { 
            background: linear-gradient(135deg, rgba(255, 215, 0, 0.2), rgba(255, 165, 0, 0.1)); 
            border: 1px solid rgba(255, 215, 0, 0.5); 
        }
        .comment.follow { 
            background: linear-gradient(135deg, rgba(40, 167, 69, 0.2), rgba(0, 200, 83, 0.1)); 
            border: 1px solid rgba(40, 167, 69, 0.5); 
        }
        .comment.share {
            background: linear-gradient(135deg, rgba(37, 244, 238, 0.2), rgba(0, 217, 255, 0.1));
            border: 1px solid rgba(37, 244, 238, 0.5);
        }
        .comment-avatar {
            width: 45px;
            height: 45px;
            border-radius: 50%;
            object-fit: cover;
            background: linear-gradient(135deg, #fe2c55, #25f4ee);
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: bold;
            font-size: 18px;
            flex-shrink: 0;
        }
        .comment-content { flex: 1; min-width: 0; }
        .comment-header {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .comment-username { 
            font-weight: bold; 
            color: #25f4ee;
            max-width: 150px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .comment-badges {
            display: flex;
            gap: 4px;
        }
        .badge {
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: bold;
        }
        .badge.subscriber { background: #fe2c55; }
        .badge.moderator { background: #9147ff; }
        .badge.top-gifter { background: gold; color: #000; }
        .comment-text { margin-top: 5px; word-break: break-word; line-height: 1.4; }
        .comment-time { font-size: 11px; opacity: 0.5; margin-top: 5px; }
        
        /* TTS Section */
        .tts-section {
            background: rgba(255,255,255,0.1);
            border-radius: 15px;
            overflow: hidden;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255,255,255,0.1);
        }
        .tts-controls {
            padding: 15px;
        }
        .tts-toggle {
            display: flex;
            align-items: center;
            gap: 12px;
            margin-bottom: 12px;
            padding: 10px;
            background: rgba(0,0,0,0.2);
            border-radius: 10px;
        }
        .switch {
            position: relative;
            width: 50px;
            height: 28px;
            flex-shrink: 0;
        }
        .switch input { opacity: 0; width: 0; height: 0; }
        .slider {
            position: absolute;
            cursor: pointer;
            top: 0; left: 0; right: 0; bottom: 0;
            background-color: #444;
            transition: .4s;
            border-radius: 28px;
        }
        .slider:before {
            position: absolute;
            content: "";
            height: 22px;
            width: 22px;
            left: 3px;
            bottom: 3px;
            background-color: white;
            transition: .4s;
            border-radius: 50%;
        }
        input:checked + .slider { background: linear-gradient(135deg, #fe2c55, #ff6b6b); }
        input:checked + .slider:before { transform: translateX(22px); }
        
        .voice-settings { margin-top: 15px; }
        .voice-settings label { 
            display: flex; 
            justify-content: space-between;
            margin: 12px 0 8px; 
            font-size: 14px; 
        }
        .voice-settings select, .voice-settings input[type="range"] {
            width: 100%;
            padding: 10px;
            border-radius: 8px;
            border: none;
            background: rgba(255,255,255,0.9);
            color: #333;
        }
        input[type="range"] {
            -webkit-appearance: none;
            height: 8px;
            background: rgba(255,255,255,0.3);
            border-radius: 4px;
            padding: 0;
        }
        input[type="range"]::-webkit-slider-thumb {
            -webkit-appearance: none;
            width: 20px;
            height: 20px;
            background: #fe2c55;
            border-radius: 50%;
            cursor: pointer;
        }
        
        .queue-info {
            padding: 15px;
            background: rgba(0,0,0,0.3);
            text-align: center;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        
        .speaking-indicator {
            display: none;
            align-items: center;
            gap: 10px;
            padding: 12px;
            background: linear-gradient(135deg, rgba(254, 44, 85, 0.3), rgba(255, 107, 107, 0.2));
            border-radius: 10px;
            margin-bottom: 15px;
            border: 1px solid rgba(254, 44, 85, 0.5);
        }
        .speaking-indicator.active { display: flex; }
        .speaking-indicator .waves {
            display: flex;
            gap: 3px;
        }
        .speaking-indicator .wave {
            width: 4px;
            height: 20px;
            background: #fe2c55;
            border-radius: 2px;
            animation: wave 0.5s ease-in-out infinite;
        }
        .speaking-indicator .wave:nth-child(2) { animation-delay: 0.1s; }
        .speaking-indicator .wave:nth-child(3) { animation-delay: 0.2s; }
        .speaking-indicator .wave:nth-child(4) { animation-delay: 0.3s; }
        .speaking-indicator .wave:nth-child(5) { animation-delay: 0.4s; }
        @keyframes wave {
            0%, 100% { height: 8px; }
            50% { height: 25px; }
        }
        .speaking-text {
            flex: 1;
            font-size: 13px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        
        /* Events Section */
        .events-section {
            margin-top: 15px;
            background: rgba(255,255,255,0.1);
            border-radius: 15px;
            overflow: hidden;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255,255,255,0.1);
        }
        .events-list {
            max-height: 200px;
            overflow-y: auto;
            padding: 10px;
        }
        .event-item {
            padding: 10px 12px;
            border-left: 3px solid #25f4ee;
            margin-bottom: 8px;
            background: rgba(0,0,0,0.2);
            border-radius: 0 8px 8px 0;
            font-size: 14px;
            animation: slideIn 0.3s ease;
        }
        .event-item.gift { border-color: gold; background: rgba(255, 215, 0, 0.1); }
        .event-item.follow { border-color: #28a745; background: rgba(40, 167, 69, 0.1); }
        .event-item.share { border-color: #25f4ee; background: rgba(37, 244, 238, 0.1); }
        .event-item .time { font-size: 11px; opacity: 0.5; }
        
        /* Room Info */
        .room-info {
            background: rgba(0,0,0,0.3);
            padding: 15px;
            border-radius: 10px;
            margin-top: 15px;
            font-size: 13px;
        }
        .room-info-item {
            display: flex;
            justify-content: space-between;
            padding: 5px 0;
            border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        .room-info-item:last-child { border: none; }
        .room-info-item .label { opacity: 0.7; }
        .room-info-item .value { color: #25f4ee; font-weight: bold; }
    </style>
</head>
<body>
    <div class="header">
        <div class="logo">🎵 TikBot</div>
        <div id="status" class="status disconnected">
            <span class="dot"></span>
            <span id="status-text">Desconectado</span>
        </div>
    </div>
    
    <div class="container">
        <div class="connect-section">
            <h2>🔗 Conectar a un Live</h2>
            <div class="input-group">
                <input type="text" id="username" placeholder="Username del streamer (ej: mrchoriker)" value="">
                <button class="btn btn-primary" onclick="connect()">
                    <span>▶️</span> Conectar
                </button>
                <button class="btn btn-danger" onclick="disconnect()">
                    <span>⏹️</span> Desconectar
                </button>
            </div>
        </div>
        
        <!-- Streamer Profile -->
        <div class="streamer-profile" id="streamer-profile">
            <div class="profile-header">
                <img src="" alt="Avatar" class="profile-avatar" id="profile-avatar">
                <div class="profile-info">
                    <div class="profile-name">
                        <span id="profile-name">Streamer</span>
                        <span class="verified" id="profile-verified" style="display:none">✓ Verificado</span>
                    </div>
                    <div class="profile-username">@<span id="profile-username">username</span></div>
                    <div class="profile-bio" id="profile-bio"></div>
                </div>
                <div class="live-badge">
                    <span class="dot"></span>
                    <span>EN VIVO</span>
                </div>
            </div>
            <div class="profile-stats">
                <div class="profile-stat">
                    <div class="value" id="profile-followers">0</div>
                    <div class="label">Seguidores</div>
                </div>
                <div class="profile-stat">
                    <div class="value" id="profile-following">0</div>
                    <div class="label">Siguiendo</div>
                </div>
                <div class="profile-stat">
                    <div class="value" id="profile-likes">0</div>
                    <div class="label">Likes Totales</div>
                </div>
            </div>
            <div class="room-info" id="room-info">
                <div class="room-info-item">
                    <span class="label">Título del Live:</span>
                    <span class="value" id="room-title">-</span>
                </div>
                <div class="room-info-item">
                    <span class="label">ID de Sala:</span>
                    <span class="value" id="room-id">-</span>
                </div>
                <div class="room-info-item">
                    <span class="label">Inicio del Live:</span>
                    <span class="value" id="room-start">-</span>
                </div>
            </div>
        </div>
        
        <!-- Live Stats -->
        <div class="stats-grid">
            <div class="stat-card">
                <div class="icon">👁️</div>
                <div class="value" id="stat-viewers">0</div>
                <div class="label">Espectadores</div>
            </div>
            <div class="stat-card">
                <div class="icon">💬</div>
                <div class="value" id="stat-comments">0</div>
                <div class="label">Comentarios</div>
            </div>
            <div class="stat-card">
                <div class="icon">❤️</div>
                <div class="value" id="stat-likes">0</div>
                <div class="label">Likes</div>
            </div>
            <div class="stat-card">
                <div class="icon">💎</div>
                <div class="value" id="stat-diamonds">0</div>
                <div class="label">Diamantes</div>
            </div>
            <div class="stat-card">
                <div class="icon">👤</div>
                <div class="value" id="stat-followers">0</div>
                <div class="label">Nuevos Seguidores</div>
            </div>
            <div class="stat-card">
                <div class="icon">📤</div>
                <div class="value" id="stat-shares">0</div>
                <div class="label">Compartidos</div>
            </div>
        </div>
        
        <div class="main-content">
            <div class="comments-section">
                <div class="section-header">
                    <span>💬 Comentarios en vivo</span>
                    <div>
                        <span id="comments-count" style="margin-right: 15px; opacity: 0.7;">0 mensajes</span>
                        <button class="btn btn-secondary" style="padding: 8px 15px; font-size: 12px;" onclick="clearComments()">🗑️ Limpiar</button>
                    </div>
                </div>
                <div class="comments-list" id="comments-list">
                    <div style="text-align: center; padding: 50px; opacity: 0.5;">
                        <p style="font-size: 40px; margin-bottom: 15px;">💬</p>
                        <p>Los comentarios aparecerán aquí cuando te conectes a un live</p>
                    </div>
                </div>
            </div>
            
            <div>
                <div class="tts-section">
                    <div class="section-header">
                        <span>🔊 Texto a Voz (TTS)</span>
                    </div>
                    <div class="tts-controls">
                        <div class="speaking-indicator" id="speaking-indicator">
                            <div class="waves">
                                <div class="wave"></div>
                                <div class="wave"></div>
                                <div class="wave"></div>
                                <div class="wave"></div>
                                <div class="wave"></div>
                            </div>
                            <span class="speaking-text" id="speaking-text">Hablando...</span>
                        </div>
                        
                        <div class="tts-toggle">
                            <label class="switch">
                                <input type="checkbox" id="tts-enabled" checked>
                                <span class="slider"></span>
                            </label>
                            <span>🎙️ Leer comentarios</span>
                        </div>
                        
                        <div class="tts-toggle">
                            <label class="switch">
                                <input type="checkbox" id="tts-username" checked>
                                <span class="slider"></span>
                            </label>
                            <span>👤 Decir nombre de usuario</span>
                        </div>
                        
                        <div class="tts-toggle">
                            <label class="switch">
                                <input type="checkbox" id="tts-gifts" checked>
                                <span class="slider"></span>
                            </label>
                            <span>🎁 Anunciar regalos</span>
                        </div>
                        
                        <div class="tts-toggle">
                            <label class="switch">
                                <input type="checkbox" id="tts-follows" checked>
                                <span class="slider"></span>
                            </label>
                            <span>👤 Anunciar seguidores</span>
                        </div>
                        
                        <div class="voice-settings">
                            <label>🗣️ Voz:</label>
                            <select id="voice-select"></select>
                            
                            <label>⚡ Velocidad: <span id="speed-value">1.0</span></label>
                            <input type="range" id="voice-speed" min="0.5" max="2" step="0.1" value="1">
                            
                            <label>🎵 Tono: <span id="pitch-value">1.0</span></label>
                            <input type="range" id="voice-pitch" min="0.5" max="2" step="0.1" value="1">
                            
                            <label>🔊 Volumen: <span id="volume-value">100%</span></label>
                            <input type="range" id="voice-volume" min="0" max="1" step="0.1" value="1">
                        </div>
                        
                        <button class="btn btn-secondary" style="width: 100%; margin-top: 15px;" onclick="testVoice()">
                            🔊 Probar Voz
                        </button>
                    </div>
                    <div class="queue-info">
                        <span>📋 Cola: <strong id="queue-count">0</strong> mensajes</span>
                        <button class="btn btn-danger" style="padding: 5px 15px; font-size: 12px;" onclick="clearQueue()">Limpiar Cola</button>
                    </div>
                </div>
                
                <div class="events-section">
                    <div class="section-header">
                        <span>🎉 Eventos Recientes</span>
                    </div>
                    <div class="events-list" id="events-list">
                        <div style="text-align: center; padding: 20px; opacity: 0.5; font-size: 13px;">
                            Los regalos y eventos aparecerán aquí
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
    
    <script>
        const socket = io();
        
        // Stats
        let stats = {
            comments: 0,
            likes: 0,
            diamonds: 0,
            followers: 0,
            shares: 0
        };
        
        // TTS Configuration
        let ttsQueue = [];
        let isSpeaking = false;
        let voices = [];
        
        // Load voices
        function loadVoices() {
            voices = speechSynthesis.getVoices();
            const voiceSelect = document.getElementById('voice-select');
            voiceSelect.innerHTML = '';
            
            // Prioritize Spanish voices
            const spanishVoices = voices.filter(v => v.lang.includes('es'));
            const otherVoices = voices.filter(v => !v.lang.includes('es'));
            
            [...spanishVoices, ...otherVoices].forEach((voice, i) => {
                const option = document.createElement('option');
                option.value = voices.indexOf(voice);
                option.textContent = voice.name + ' (' + voice.lang + ')';
                if (voice.name.includes('Paulina') || voice.name.includes('Monica') || 
                    voice.lang === 'es-MX' || voice.lang === 'es-ES') {
                    option.selected = true;
                }
                voiceSelect.appendChild(option);
            });
        }
        
        speechSynthesis.onvoiceschanged = loadVoices;
        setTimeout(loadVoices, 100);
        
        // Sliders
        document.getElementById('voice-speed').oninput = function() {
            document.getElementById('speed-value').textContent = this.value;
        };
        document.getElementById('voice-pitch').oninput = function() {
            document.getElementById('pitch-value').textContent = this.value;
        };
        document.getElementById('voice-volume').oninput = function() {
            document.getElementById('volume-value').textContent = Math.round(this.value * 100) + '%';
        };
        
        // Clean text for TTS
        function cleanText(text) {
            return text
                .replace(/[\\u{1F600}-\\u{1F64F}]/gu, '')
                .replace(/[\\u{1F300}-\\u{1F5FF}]/gu, '')
                .replace(/[\\u{1F680}-\\u{1F6FF}]/gu, '')
                .replace(/[\\u{1F1E0}-\\u{1F1FF}]/gu, '')
                .replace(/[\\u{2600}-\\u{26FF}]/gu, '')
                .replace(/[\\u{2700}-\\u{27BF}]/gu, '')
                .replace(/[\\u{1F900}-\\u{1F9FF}]/gu, '')
                .replace(/[\\u{1FA00}-\\u{1FAFF}]/gu, '')
                .replace(/𓃰/g, '')
                .replace(/@[\\S]+/g, '')
                .replace(/\\s+/g, ' ')
                .trim()
                .substring(0, 200);
        }
        
        // Process TTS queue
        function processQueue() {
            if (isSpeaking || ttsQueue.length === 0) return;
            
            isSpeaking = true;
            const message = ttsQueue.shift();
            updateQueueCount();
            
            const utterance = new SpeechSynthesisUtterance(message);
            const voiceIndex = document.getElementById('voice-select').value;
            if (voices[voiceIndex]) utterance.voice = voices[voiceIndex];
            utterance.rate = parseFloat(document.getElementById('voice-speed').value);
            utterance.pitch = parseFloat(document.getElementById('voice-pitch').value);
            utterance.volume = parseFloat(document.getElementById('voice-volume').value);
            
            document.getElementById('speaking-indicator').classList.add('active');
            document.getElementById('speaking-text').textContent = message.substring(0, 60) + (message.length > 60 ? '...' : '');
            
            utterance.onend = () => {
                isSpeaking = false;
                document.getElementById('speaking-indicator').classList.remove('active');
                setTimeout(processQueue, 300);
            };
            
            utterance.onerror = () => {
                isSpeaking = false;
                document.getElementById('speaking-indicator').classList.remove('active');
                processQueue();
            };
            
            speechSynthesis.speak(utterance);
        }
        
        function updateQueueCount() {
            document.getElementById('queue-count').textContent = ttsQueue.length;
        }
        
        function speak(text, priority = false) {
            if (!document.getElementById('tts-enabled').checked) return;
            
            const cleanedText = cleanText(text);
            if (!cleanedText || cleanedText.length < 2) return;
            
            if (priority) {
                ttsQueue.unshift(cleanedText);
            } else {
                if (ttsQueue.length < 50) { // Limit queue
                    ttsQueue.push(cleanedText);
                }
            }
            updateQueueCount();
            processQueue();
        }
        
        function clearQueue() {
            speechSynthesis.cancel();
            ttsQueue = [];
            isSpeaking = false;
            updateQueueCount();
            document.getElementById('speaking-indicator').classList.remove('active');
        }
        
        function testVoice() {
            speak('Hola! Este es un test de la voz seleccionada para TikBot.', true);
        }
        
        // Connect/Disconnect
        function connect() {
            const username = document.getElementById('username').value.trim();
            if (!username) {
                alert('Ingresa el username del streamer');
                return;
            }
            setStatus('connecting', 'Conectando a ' + username + '...');
            socket.emit('connect-live', username);
        }
        
        function disconnect() {
            socket.emit('disconnect-live');
            clearQueue();
        }
        
        function setStatus(type, text) {
            const statusEl = document.getElementById('status');
            statusEl.className = 'status ' + type;
            document.getElementById('status-text').textContent = text;
        }
        
        function clearComments() {
            document.getElementById('comments-list').innerHTML = '';
            stats.comments = 0;
            updateStat('comments', 0);
            document.getElementById('comments-count').textContent = '0 mensajes';
        }
        
        // Format numbers
        function formatNumber(num) {
            if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
            if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
            return num.toString();
        }
        
        // Update stat with animation
        function updateStat(id, value) {
            const el = document.getElementById('stat-' + id);
            el.textContent = formatNumber(value);
            el.classList.add('updated');
            setTimeout(() => el.classList.remove('updated'), 300);
        }
        
        // Update streamer profile
        function updateProfile(data) {
            const profile = document.getElementById('streamer-profile');
            profile.classList.add('visible');
            
            if (data.profilePictureUrl) {
                document.getElementById('profile-avatar').src = data.profilePictureUrl;
            }
            document.getElementById('profile-name').textContent = data.nickname || data.uniqueId;
            document.getElementById('profile-username').textContent = data.uniqueId;
            document.getElementById('profile-bio').textContent = data.bioDescription || '';
            
            if (data.isVerified) {
                document.getElementById('profile-verified').style.display = 'inline';
            }
            
            document.getElementById('profile-followers').textContent = formatNumber(data.followerCount || 0);
            document.getElementById('profile-following').textContent = formatNumber(data.followingCount || 0);
            document.getElementById('profile-likes').textContent = formatNumber(data.likesCount || 0);
        }
        
        // Update room info
        function updateRoomInfo(data) {
            document.getElementById('room-title').textContent = data.title || 'Sin título';
            document.getElementById('room-id').textContent = data.roomId || '-';
            if (data.startTime) {
                const start = new Date(data.startTime);
                document.getElementById('room-start').textContent = start.toLocaleTimeString();
            }
        }
        
        // Add comment to list
        function addComment(data, type = 'chat') {
            const list = document.getElementById('comments-list');
            
            // Remove placeholder
            if (list.querySelector('div[style*="text-align: center"]')) {
                list.innerHTML = '';
            }
            
            const div = document.createElement('div');
            div.className = 'comment ' + type;
            
            const initial = data.username ? data.username.charAt(0).toUpperCase() : '?';
            const time = new Date().toLocaleTimeString();
            const avatarHtml = data.avatar 
                ? '<img src="' + data.avatar + '" class="comment-avatar" onerror="this.style.display=\\'none\\'">'
                : '<div class="comment-avatar">' + initial + '</div>';
            
            let badgesHtml = '';
            if (data.isSubscriber) badgesHtml += '<span class="badge subscriber">SUB</span>';
            if (data.isModerator) badgesHtml += '<span class="badge moderator">MOD</span>';
            if (data.isTopGifter) badgesHtml += '<span class="badge top-gifter">TOP</span>';
            
            div.innerHTML = \`
                \${avatarHtml}
                <div class="comment-content">
                    <div class="comment-header">
                        <span class="comment-username">\${data.username || 'Usuario'}</span>
                        <div class="comment-badges">\${badgesHtml}</div>
                    </div>
                    <div class="comment-text">\${data.text || ''}</div>
                    <div class="comment-time">\${time}</div>
                </div>
            \`;
            
            list.insertBefore(div, list.firstChild);
            
            // Update count
            stats.comments++;
            document.getElementById('comments-count').textContent = stats.comments + ' mensajes';
            
            // Limit comments
            while (list.children.length > 200) {
                list.removeChild(list.lastChild);
            }
        }
        
        // Add event
        function addEvent(icon, text, type = '') {
            const list = document.getElementById('events-list');
            
            // Remove placeholder
            if (list.querySelector('div[style*="text-align: center"]')) {
                list.innerHTML = '';
            }
            
            const div = document.createElement('div');
            div.className = 'event-item ' + type;
            const time = new Date().toLocaleTimeString();
            div.innerHTML = icon + ' ' + text + ' <span class="time">(' + time + ')</span>';
            list.insertBefore(div, list.firstChild);
            
            while (list.children.length > 50) {
                list.removeChild(list.lastChild);
            }
        }
        
        // Socket events
        socket.on('connected', (data) => {
            setStatus('connected', 'En vivo: ' + data.username);
            speak('Conectado al live de ' + data.username);
            
            // Reset stats
            stats = { comments: 0, likes: 0, diamonds: 0, followers: 0, shares: 0 };
            ['comments', 'likes', 'diamonds', 'followers', 'shares'].forEach(s => updateStat(s, 0));
            
            if (data.streamerInfo) {
                updateProfile(data.streamerInfo);
            }
            if (data.roomInfo) {
                updateRoomInfo(data.roomInfo);
            }
        });
        
        socket.on('streamerInfo', (data) => {
            updateProfile(data);
        });
        
        socket.on('roomInfo', (data) => {
            updateRoomInfo(data);
        });
        
        socket.on('disconnected', () => {
            setStatus('disconnected', 'Desconectado');
            document.getElementById('streamer-profile').classList.remove('visible');
        });
        
        socket.on('error', (msg) => {
            setStatus('disconnected', 'Error');
            alert('Error: ' + msg);
        });
        
        socket.on('chat', (data) => {
            addComment({ 
                username: data.uniqueId, 
                text: data.comment,
                avatar: data.profilePictureUrl,
                isSubscriber: data.isSubscriber,
                isModerator: data.isModerator
            }, 'chat');
            updateStat('comments', stats.comments);
            
            if (document.getElementById('tts-enabled').checked) {
                let msg = data.comment;
                if (document.getElementById('tts-username').checked) {
                    msg = data.uniqueId + ' dice: ' + data.comment;
                }
                speak(msg);
            }
        });
        
        socket.on('gift', (data) => {
            const text = data.uniqueId + ' envió ' + data.repeatCount + 'x ' + data.giftName;
            addComment({ 
                username: data.uniqueId, 
                text: '🎁 ' + text,
                avatar: data.profilePictureUrl,
                isTopGifter: data.isTopGifter
            }, 'gift');
            addEvent('🎁', text, 'gift');
            
            stats.diamonds += (data.diamondCount || 1) * data.repeatCount;
            updateStat('diamonds', stats.diamonds);
            
            if (document.getElementById('tts-gifts').checked) {
                speak(text, true);
            }
        });
        
        socket.on('follow', (data) => {
            addComment({ 
                username: data.uniqueId, 
                text: '¡Nuevo seguidor!',
                avatar: data.profilePictureUrl
            }, 'follow');
            addEvent('👤', data.uniqueId + ' te sigue ahora', 'follow');
            
            stats.followers++;
            updateStat('followers', stats.followers);
            
            if (document.getElementById('tts-follows').checked) {
                speak('Nuevo seguidor: ' + data.uniqueId, true);
            }
        });
        
        socket.on('like', (data) => {
            stats.likes += data.likeCount || 1;
            updateStat('likes', stats.likes);
        });
        
        socket.on('share', (data) => {
            addComment({ 
                username: data.uniqueId, 
                text: '📤 Compartió el live'
            }, 'share');
            addEvent('📤', data.uniqueId + ' compartió el live', 'share');
            
            stats.shares++;
            updateStat('shares', stats.shares);
        });
        
        socket.on('roomUser', (data) => {
            stats.viewers = data.viewerCount || 0;
            updateStat('viewers', stats.viewers);
        });
        
        // Sincronización de estadísticas desde el servidor
        socket.on('syncStats', (serverStats) => {
            stats.viewers = serverStats.viewers;
            stats.comments = serverStats.comments;
            stats.likes = serverStats.likes;
            stats.diamonds = serverStats.diamonds;
            stats.followers = serverStats.followers;
            stats.shares = serverStats.shares;
            
            updateStat('viewers', stats.viewers);
            updateStat('comments', stats.comments);
            updateStat('likes', stats.likes);
            updateStat('diamonds', stats.diamonds);
            updateStat('followers', stats.followers);
            updateStat('shares', stats.shares);
            
            document.getElementById('comments-count').textContent = stats.comments + ' mensajes';
        });
        
        // Enable audio on first interaction
        document.body.addEventListener('click', () => {
            if (speechSynthesis.paused) speechSynthesis.resume();
            // iOS fix
            const utterance = new SpeechSynthesisUtterance('');
            utterance.volume = 0;
            speechSynthesis.speak(utterance);
        }, { once: true });
        
        // Keep speech synthesis alive
        setInterval(() => {
            if (!isSpeaking && ttsQueue.length > 0) {
                processQueue();
            }
        }, 1000);
    </script>
</body>
</html>
    `);
});

// Socket.IO events
io.on('connection', (socket) => {
    console.log('👤 Cliente conectado');
    
    // Enviar estado actual al nuevo cliente
    if (isConnected && currentStreamer) {
        socket.emit('connected', { 
            roomId: roomInfo?.roomId, 
            username: currentStreamer,
            streamerInfo,
            roomInfo
        });
        
        // Enviar estadísticas actuales
        socket.emit('syncStats', globalStats);
        
        // Enviar historial de comentarios
        commentsHistory.forEach(comment => {
            socket.emit('chat', comment);
        });
        
        // Enviar historial de eventos
        eventsHistory.forEach(event => {
            socket.emit(event.type, event.data);
        });
    }
    
    socket.on('connect-live', async (username) => {
        console.log('📺 Intentando conectar a:', username);
        
        // Disconnect previous
        if (currentConnection) {
            try { currentConnection.disconnect(); } catch (e) {}
        }
        
        // Reset stats
        globalStats = { viewers: 0, comments: 0, likes: 0, diamonds: 0, followers: 0, shares: 0 };
        commentsHistory = [];
        eventsHistory = [];
        
        try {
            currentConnection = new WebcastPushConnection(username, {
                processInitialData: true,
                fetchRoomInfoOnConnect: true
            });
            
            const state = await currentConnection.connect();
            isConnected = true;
            currentStreamer = username;
            
            console.log('✅ Conectado a la sala:', state.roomId);
            
            // Debug: ver qué datos tenemos
            console.log('📊 Room Info:', JSON.stringify(state.roomInfo || {}, null, 2));
            
            // Extraer info del owner (streamer) desde roomInfo
            const owner = state.roomInfo?.owner || state.roomInfo?.Owner || {};
            const roomData = state.roomInfo || {};
            
            // Get streamer info
            const localStreamerInfo = {
                uniqueId: owner.uniqueId || owner.unique_id || state.uniqueId || username,
                nickname: owner.nickname || owner.Nickname || state.nickname || username,
                profilePictureUrl: owner.profilePictureUrl || owner.avatarThumb?.urlList?.[0] || owner.AvatarThumb?.UrlList?.[0] || state.profilePictureUrl,
                followerCount: owner.followerCount || owner.FollowerCount || state.followerCount || 0,
                followingCount: owner.followingCount || owner.FollowingCount || state.followingCount || 0,
                likesCount: owner.likesCount || owner.likes_count || owner.TotalUser || state.likesCount || 0,
                bioDescription: owner.bioDescription || owner.bio_description || owner.Signature || state.bioDescription || '',
                isVerified: owner.isVerified || owner.verified || state.isVerified || false
            };
            
            roomInfo = {
                roomId: state.roomId,
                title: roomData.title || roomData.Title || state.title || 'Sin título',
                startTime: (roomData.createTime || roomData.create_time || state.createTime) ? (roomData.createTime || roomData.create_time || state.createTime) * 1000 : Date.now(),
                viewerCount: roomData.userCount || roomData.user_count || 0,
                likeCount: roomData.likeCount || roomData.like_count || 0
            };
            
            // Guardar info globalmente
            streamerInfo = localStreamerInfo;
            
            console.log('👤 Streamer Info:', streamerInfo);
            
            // Emitir a TODOS los clientes conectados
            io.emit('connected', { 
                roomId: state.roomId, 
                username,
                streamerInfo,
                roomInfo
            });
            
            // Chat
            currentConnection.on('chat', (data) => {
                try {
                    console.log('💬', data.uniqueId + ':', data.comment);
                    
                    const chatData = {
                        uniqueId: data.uniqueId,
                        comment: data.comment,
                        userId: data.userId,
                        profilePictureUrl: data.profilePictureUrl,
                        isSubscriber: data.isSubscriber,
                        isModerator: data.isModerator,
                        timestamp: Date.now()
                    };
                    
                    // Guardar en historial (max 100)
                    commentsHistory.push(chatData);
                    if (commentsHistory.length > 100) commentsHistory.shift();
                    
                    // Actualizar stats globales
                    globalStats.comments++;
                    
                    // Emitir a TODOS
                    io.emit('chat', chatData);
                    io.emit('syncStats', globalStats);
                } catch (error) {
                    console.error('❌ Error en chat event:', error.message);
                    console.error('Stack:', error.stack);
                }
            });
            
            // Gifts
            currentConnection.on('gift', (data) => {
                if (data.giftType === 1 && data.repeatEnd) {
                    console.log('🎁', data.uniqueId + ':', data.repeatCount + 'x', data.giftName);
                    
                    const giftData = {
                        uniqueId: data.uniqueId,
                        giftName: data.giftName,
                        giftId: data.giftId,
                        repeatCount: data.repeatCount,
                        diamondCount: data.diamondCount || 0,
                        profilePictureUrl: data.profilePictureUrl
                    };
                    
                    // Actualizar stats
                    globalStats.diamonds += (data.diamondCount || 1) * data.repeatCount;
                    
                    // Guardar evento
                    eventsHistory.push({ type: 'gift', data: giftData });
                    if (eventsHistory.length > 50) eventsHistory.shift();
                    
                    io.emit('gift', giftData);
                    io.emit('syncStats', globalStats);
                    
                } else if (data.giftType !== 1) {
                    // Non-repeatable gift
                    console.log('🎁', data.uniqueId + ':', data.giftName);
                    
                    const giftData = {
                        uniqueId: data.uniqueId,
                        giftName: data.giftName,
                        giftId: data.giftId,
                        repeatCount: 1,
                        diamondCount: data.diamondCount || 0,
                        profilePictureUrl: data.profilePictureUrl
                    };
                    
                    globalStats.diamonds += data.diamondCount || 1;
                    eventsHistory.push({ type: 'gift', data: giftData });
                    
                    io.emit('gift', giftData);
                    io.emit('syncStats', globalStats);
                }
            });
            
            // Follows
            currentConnection.on('follow', (data) => {
                console.log('👤 Nuevo seguidor:', data.uniqueId);
                
                globalStats.followers++;
                
                const followData = { 
                    uniqueId: data.uniqueId,
                    profilePictureUrl: data.profilePictureUrl
                };
                
                eventsHistory.push({ type: 'follow', data: followData });
                
                io.emit('follow', followData);
                io.emit('syncStats', globalStats);
            });
            
            // Likes
            currentConnection.on('like', (data) => {
                globalStats.likes += data.likeCount || 1;
                
                io.emit('like', { 
                    uniqueId: data.uniqueId, 
                    likeCount: data.likeCount,
                    totalLikeCount: data.totalLikeCount
                });
                io.emit('syncStats', globalStats);
            });
            
            // Shares
            currentConnection.on('share', (data) => {
                console.log('📤', data.uniqueId, 'compartió');
                
                globalStats.shares++;
                
                const shareData = { uniqueId: data.uniqueId };
                eventsHistory.push({ type: 'share', data: shareData });
                
                io.emit('share', shareData);
                io.emit('syncStats', globalStats);
            });
            
            // Room stats (viewers)
            currentConnection.on('roomUser', (data) => {
                globalStats.viewers = data.viewerCount || 0;
                
                io.emit('roomUser', { 
                    viewerCount: data.viewerCount,
                    topViewers: data.topViewers
                });
                io.emit('syncStats', globalStats);
            });
            
            // Stream end
            currentConnection.on('streamEnd', () => {
                console.log('📺 Stream terminado');
                isConnected = false;
                io.emit('disconnected');
            });
            
            // Disconnected
            currentConnection.on('disconnected', () => {
                console.log('⚠️ Desconectado');
                isConnected = false;
                io.emit('disconnected');
            });
            
        } catch (error) {
            console.error('❌ Error:', error.message);
            console.error('Stack:', error.stack);
            socket.emit('error', error.message || 'No se pudo conectar. ¿El usuario está en live?');
        }
    });
    
    socket.on('disconnect-live', () => {
        if (currentConnection) {
            try { currentConnection.disconnect(); } catch (e) {}
            currentConnection = null;
            isConnected = false;
        }
        io.emit('disconnected');
        console.log('🔌 Desconectado por usuario');
    });
    
    socket.on('disconnect', () => {
        console.log('👤 Cliente desconectado');
    });
});

server.listen(PORT, '0.0.0.0', () => {
    const { networkInterfaces } = require('os');
    const nets = networkInterfaces();
    let localIP = 'localhost';
    
    for (const name of Object.keys(nets)) {
        for (const net of nets[name]) {
            if (net.family === 'IPv4' && !net.internal) {
                localIP = net.address;
                break;
            }
        }
    }
    
    console.log(`
╔══════════════════════════════════════════════════════════════╗
║                                                              ║
║   🎵 TikBot - Lector de Comentarios con TTS                 ║
║                                                              ║
║   Servidor corriendo en:                                     ║
║   • Local:    http://localhost:${PORT}                        ║
║   • Red:      http://${localIP}:${PORT}                       ║
║                                                              ║
║   📱 El streamer puede abrir la URL de Red en su celular    ║
║      para escuchar los comentarios en voz alta              ║
║                                                              ║
╚══════════════════════════════════════════════════════════════╝
    `);
});