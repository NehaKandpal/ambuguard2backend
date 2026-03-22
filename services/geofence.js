class GeofenceService {
    constructor() {
        // Mock signal data - will be fetched from DB in real scenario
        this.signals = [
            {
                id: 1,
                name: "Signal 1",
                lat: 28.6575,
                lon: 77.231,
                radius: 150,
            },
            {
                id: 2,
                name: "Signal 2",
                lat: 28.659,
                lon: 77.233,
                radius: 150,
            },
            {
                id: 3,
                name: "Signal 3",
                lat: 28.661,
                lon: 77.235,
                radius: 150,
            },
        ];

        this.lastTriggered = {}; // Track which signals already triggered
    }

    /**
     * Calculate distance between two coordinates using Haversine formula
     * @param {number} lat1 - Latitude 1
     * @param {number} lon1 - Longitude 1
     * @param {number} lat2 - Latitude 2
     * @param {number} lon2 - Longitude 2
     * @returns {number} Distance in meters
     */
    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371e3; // Earth's radius in meters
        const φ1 = (lat1 * Math.PI) / 180;
        const φ2 = (lat2 * Math.PI) / 180;
        const Δφ = ((lat2 - lat1) * Math.PI) / 180;
        const Δλ = ((lon2 - lon1) * Math.PI) / 180;

        const a =
            Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);

        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        return R * c;
    }

    /**
     * Check which signals are within geofence
     * @param {object} location - {latitude, longitude, ambulance_id, heading}
     * @param {function} callback - Returns array of triggered signals
     */
    checkGeofences(location, callback) {
        const triggeredSignals = [];
        const { latitude, longitude, ambulance_id, heading } = location;

        this.signals.forEach((signal) => {
            const distance = this.calculateDistance(
                latitude,
                longitude,
                signal.lat,
                signal.lon
            );

            const withinGeofence = distance < signal.radius;
            const isMovingToward = this.isMovingToward(
                latitude,
                longitude,
                signal.lat,
                signal.lon,
                heading
            );

            // Check if signal should be triggered
            if (withinGeofence && isMovingToward) {
                // Avoid duplicate triggers - only trigger once per signal per trip
                const signalKey = `${ambulance_id}_${signal.id}`;

                if (!this.lastTriggered[signalKey]) {
                    triggeredSignals.push({
                        ...signal,
                        distance: Math.round(distance),
                    });

                    this.lastTriggered[signalKey] = true;

                    // Clear trigger after 2 minutes (allow re-trigger if ambulance returns)
                    setTimeout(() => {
                        delete this.lastTriggered[signalKey];
                    }, 120000);
                }
            } else if (!withinGeofence) {
                // Reset trigger if ambulance leaves geofence
                const signalKey = `${ambulance_id}_${signal.id}`;
                delete this.lastTriggered[signalKey];
            }
        });

        callback(triggeredSignals);
    }

    /**
     * Check if ambulance is moving toward the signal
     * @returns {boolean}
     */
    isMovingToward(curLat, curLon, sigLat, sigLon, heading) {
        if (!heading) return true; // Default to true if heading not available

        // Calculate angle to signal
        const angleToSignal = Math.atan2(
            sigLon - curLon,
            sigLat - curLat
        );

        // Convert heading to radians
        const headingRad = (heading * Math.PI) / 180;

        // Check if heading is within ±90 degrees of signal angle
        const angleDiff = Math.abs(headingRad - angleToSignal);
        const normalizedDiff = Math.min(angleDiff, 2 * Math.PI - angleDiff);

        return normalizedDiff < (Math.PI / 2) * 1.5; // Allow some tolerance
    }

    /**
     * Get next signals on route
     * @returns {array} Array of upcoming signals
     */
    getUpcomingSignals(curLat, curLon, destLat, destLon) {
        return this.signals
            .map((signal) => ({
                ...signal,
                distance: this.calculateDistance(curLat, curLon, signal.lat, signal.lon),
                directionToSignal: this.calculateBearing(
                    curLat,
                    curLon,
                    signal.lat,
                    signal.lon
                ),
            }))
            .sort((a, b) => a.distance - b.distance);
    }

    /**
     * Calculate bearing between two points
     */
    calculateBearing(lat1, lon1, lat2, lon2) {
        const y = Math.sin((lon2 - lon1) * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180));
        const x =
            Math.cos(lat1 * (Math.PI / 180)) * Math.sin(lat2 * (Math.PI / 180)) -
            Math.sin(lat1 * (Math.PI / 180)) *
            Math.cos(lat2 * (Math.PI / 180)) *
            Math.cos((lon2 - lon1) * (Math.PI / 180));

        const bearing = Math.atan2(y, x);
        return ((bearing * 180) / Math.PI + 360) % 360;
    }
}

module.exports = GeofenceService;
