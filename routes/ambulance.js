const express = require("express");
const router = express.Router();
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-change-in-production";

// Middleware to verify token
const verifyToken = (req, res, next) => {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
        return res.status(401).json({ error: "No token provided" });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        res.status(401).json({ error: "Invalid token" });
    }
};

// Get current ambulance status
router.get("/me", verifyToken, async (req, res) => {
    try {
        const db = req.app.locals.db;
        const ambulance = await db.get(
            "SELECT * FROM ambulances WHERE id = ?",
            [req.user.ambulance_id]
        );

        res.json(ambulance || { error: "Ambulance not found" });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Start emergency
router.post("/start", verifyToken, async (req, res) => {
    try {
        const { destination_lat, destination_lon, priority } = req.body;
        const db = req.app.locals.db;
        const io = req.app.locals.io;

        if (!destination_lat || !destination_lon) {
            return res.status(400).json({ error: "Destination required" });
        }

        // Update ambulance status
        await db.run(
            "UPDATE ambulances SET status = ?, destination_lat = ?, destination_lon = ?, started_at = ? WHERE id = ?",
            ["emergency", destination_lat, destination_lon, new Date(), req.user.ambulance_id]
        );

        // Broadcast emergency start
        io.emit("emergency:started", {
            ambulance_id: req.user.ambulance_id,
            destination: { lat: destination_lat, lon: destination_lon },
            priority: priority || "normal",
            timestamp: new Date(),
        });

        res.json({
            success: true,
            message: "Emergency started",
            ambulance_id: req.user.ambulance_id,
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Update ambulance location
router.post("/location", verifyToken, async (req, res) => {
    try {
        const { latitude, longitude, heading, speed } = req.body;
        const db = req.app.locals.db;
        const io = req.app.locals.io;
        const geofence = req.app.locals.geofence;

        // Update location in database
        await db.run(
            "UPDATE ambulances SET current_latitude = ?, current_longitude = ? WHERE id = ?",
            [latitude, longitude, req.user.ambulance_id]
        );

        const locationData = {
            ambulance_id: req.user.ambulance_id,
            latitude,
            longitude,
            heading,
            speed,
            timestamp: new Date(),
        };

        // Check geofences
        geofence.checkGeofences(locationData, (triggeredSignals) => {
            if (triggeredSignals.length > 0) {
                console.log("🚦 Signals triggered:", triggeredSignals);

                triggeredSignals.forEach((signal) => {
                    // Send MQTT command
                    req.app.locals.mqtt.publishCommand(signal.id, "GREEN");

                    // Log incident
                    db.logIncident(req.user.ambulance_id, signal.id, "AUTO_PREEMPTION");

                    // Broadcast to all clients
                    io.emit("signal:preempted", {
                        signal_id: signal.id,
                        status: "GREEN",
                        distance: signal.distance,
                        ambulance_id: req.user.ambulance_id,
                        timestamp: new Date(),
                    });

                    // Auto-reset signal after 30 seconds
                    setTimeout(() => {
                        req.app.locals.mqtt.publishCommand(signal.id, "RED");
                        io.emit("signal:reset", {
                            signal_id: signal.id,
                            status: "RED",
                        });
                    }, 30000);
                });
            }
        });

        // Broadcast location to all connected clients (for admin dashboard)
        io.emit("ambulance:location", locationData);

        res.json({ success: true, triggered_signals: triggeredSignals || [] });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// End emergency
router.post("/stop", verifyToken, async (req, res) => {
    try {
        const db = req.app.locals.db;
        const io = req.app.locals.io;

        await db.run(
            "UPDATE ambulances SET status = ? WHERE id = ?",
            ["idle", req.user.ambulance_id]
        );

        // Reset all signals to RED
        const signals = await db.all("SELECT id FROM signals");
        signals.forEach((signal) => {
            req.app.locals.mqtt.publishCommand(signal.id, "RED");
        });

        io.emit("emergency:ended", {
            ambulance_id: req.user.ambulance_id,
            timestamp: new Date(),
        });

        res.json({ success: true, message: "Emergency ended" });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
