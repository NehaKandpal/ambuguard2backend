const mqtt = require("mqtt");

class MqttService {
    constructor() {
        this.client = null;
        this.isConnected = false;
    }

    connect() {
        // For local MQTT broker (Mosquitto)
        // In production, use: mqtt://your-mqtt-broker.com
        const brokerUrl = process.env.MQTT_BROKER || "mqtt://localhost:1883";

        this.client = mqtt.connect(brokerUrl, {
            clientId: "ambulance-backend",
            clean: true,
            reconnectPeriod: 1000,
        });

        this.client.on("connect", () => {
            console.log("✅ MQTT broker connected");
            this.isConnected = true;

            // Subscribe to signal status updates
            this.client.subscribe("ambulance/signal/+/status", (err) => {
                if (err) console.error("MQTT subscribe error:", err);
                else console.log("📡 Subscribed to signal status");
            });
        });

        this.client.on("message", (topic, message) => {
            console.log(`📨 MQTT message on ${topic}:`, message.toString());
        });

        this.client.on("error", (err) => {
            console.error("❌ MQTT error:", err);
            this.isConnected = false;
        });

        this.client.on("disconnect", () => {
            console.log("❌ MQTT disconnected");
            this.isConnected = false;
        });
    }

    publishCommand(signalId, command) {
        if (!this.isConnected) {
            console.warn("⚠️ MQTT not connected, command not sent:", signalId, command);
            return false;
        }

        const topic = `ambulance/signal/${signalId}/command`;
        const payload = JSON.stringify({
            signal_id: signalId,
            command: command,
            timestamp: new Date().toISOString(),
        });

        this.client.publish(topic, payload, { qos: 1 }, (err) => {
            if (err) {
                console.error("❌ MQTT publish error:", err);
                return false;
            }
            console.log(`✅ Command sent to signal ${signalId}: ${command}`);
            return true;
        });
    }

    disconnect() {
        if (this.client) {
            this.client.end();
            console.log("MQTT disconnected");
        }
    }
}

module.exports = MqttService;
