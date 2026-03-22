const express = require("express");
const http = require("http");
const socketIo = require("socket.io");
const cors = require("cors");
const path = require("path");
require("dotenv").config();

const DatabaseManager = require("./services/database");
const MqttService = require("./services/mqtt");
const GeofenceService = require("./services/geofence");

const authRoutes = require("./routes/auth");
const ambulanceRoutes = require("./routes/ambulance");
const signalRoutes = require("./routes/signals");
const incidentRoutes = require("./routes/incidents");

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: { origin: "*", methods: ["GET", "POST"] },
});

// Middleware
app.use(cors());
app.use(express.json());

// Initialize Services
const db = new DatabaseManager();
const mqtt = new MqttService();
const geofence = new GeofenceService();

// Attach services to app for use in routes
app.locals.db = db;
app.locals.mqtt = mqtt;
app.locals.geofence = geofence;
app.locals.io = io;

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/ambulance", ambulanceRoutes);
app.use("/api/signals", signalRoutes);
app.use("/api/incidents", incidentRoutes);

// Health check
app.get("/health", (req, res) => {
    res.json({ status: "Backend running", timestamp: new Date() });
});

// WebSocket Connection
io.on("connection", (socket) => {
    console.log("✅ Client connected:", socket.id);

    socket.on("ambulance:location", (data) => {
        console.log("📍 Location update:", data);

        // Check geofences
        geofence.checkGeofences(data, (triggeredSignals) => {
            if (triggeredSignals.length > 0) {
                console.log("🚦 Triggered signals:", triggeredSignals);

                // Send MQTT commands
                triggeredSignals.forEach((signal) => {
                    mqtt.publishCommand(signal.id, "GREEN");

                    // Log incident
                    db.logIncident(data.ambulance_id, signal.id, "AUTO_PREEMPTION");

                    // Broadcast to admin
                    io.emit("signal:status", {
                        signal_id: signal.id,
                        status: "GREEN",
                        triggered_by: data.ambulance_id,
                    });

                    // Auto-reset after 30 seconds
                    setTimeout(() => {
                        mqtt.publishCommand(signal.id, "RED");
                    }, 30000);
                });
            }
        });

        // Broadcast location to all connected clients
        io.emit("ambulance:update", data);
    });

    socket.on("disconnect", () => {
        console.log("❌ Client disconnected:", socket.id);
    });
});

// Error handling
app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: err.message });
});

// Start server
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`\n🚑 AmbuGuard Backend running on http://localhost:${PORT}`);
    console.log(`📡 WebSocket available at ws://localhost:${PORT}\n`);

    // Initialize database
    db.init();

    // Connect to MQTT
    mqtt.connect();
});

module.exports = server;
