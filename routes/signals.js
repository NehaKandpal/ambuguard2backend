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

// Get all signals
router.get("/all", verifyToken, async (req, res) => {
    try {
        const db = req.app.locals.db;
        const signals = await db.all("SELECT * FROM signals");
        res.json(signals);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get signal by ID
router.get("/:id", verifyToken, async (req, res) => {
    try {
        const db = req.app.locals.db;
        const signal = await db.get("SELECT * FROM signals WHERE id = ?", [
            req.params.id,
        ]);
        res.json(signal);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Admin: Override signal manually
router.post("/:id/override", verifyToken, async (req, res) => {
    try {
        // Only admins can override
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Admin access required" });
        }

        const { command } = req.body;
        const signalId = req.params.id;

        if (!["RED", "GREEN", "AMBER"].includes(command)) {
            return res.status(400).json({ error: "Invalid command" });
        }

        const db = req.app.locals.db;
        const mqtt = req.app.locals.mqtt;
        const io = req.app.locals.io;

        // Update signal status in DB
        await db.run("UPDATE signals SET status = ? WHERE id = ?", [
            command,
            signalId,
        ]);

        // Send MQTT command
        mqtt.publishCommand(signalId, command);

        // Log incident
        db.logIncident(null, signalId, "ADMIN_OVERRIDE");

        // Broadcast to all clients
        io.emit("signal:override", {
            signal_id: signalId,
            status: command,
            overridden_by: req.user.username,
            timestamp: new Date(),
        });

        res.json({
            success: true,
            message: `Signal ${signalId} set to ${command}`,
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// System reset - set all signals to RED
router.post("/system/reset", verifyToken, async (req, res) => {
    try {
        // Only admins can reset
        if (req.user.role !== "admin") {
            return res.status(403).json({ error: "Admin access required" });
        }

        const db = req.app.locals.db;
        const mqtt = req.app.locals.mqtt;
        const io = req.app.locals.io;

        // Update all signals to RED
        await db.run("UPDATE signals SET status = ?", ["RED"]);

        // Send MQTT commands
        const signals = await db.all("SELECT id FROM signals");
        signals.forEach((signal) => {
            mqtt.publishCommand(signal.id, "RED");
        });

        io.emit("system:reset", {
            message: "All signals reset to RED",
            timestamp: new Date(),
        });

        res.json({ success: true, message: "System reset complete" });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
