// ==UserScript==
// @name         GeoFS Lights Lite - Multiplayer Sync
// @namespace    http://tampermonkey.net
// @version      1.4
// @description  Syncs GeoFS Lights Lite (v2.9.0) switches across GeoFS 4.0 multiplayer
// @match        https://www.geo-fs.com/geofs.php*
// @match        https://geo-fs.com/geofs.php*
// @match        https://geo-fs.com*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
    'use strict';

    const SERVER_URL = 'https://royal-thunder-08a3.dviruna.workers.dev';
    let remoteLightStates = {};
    let renderedLights = {};

    function createGlowTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
        gradient.addColorStop(0.25, 'rgba(255, 255, 255, 0.85)');
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 64, 64);
        return canvas.toDataURL();
    }

    const glowImage = createGlowTexture();

    function getMyLightState() {
        try {
            const raw = localStorage.getItem('geofsLightsLite.settings.v2');
            if (raw) {
                const parsed = JSON.parse(raw);
                const sw = parsed.switches || {};
                const masterHeadlights = parsed.headlights !== false;

                return {
                    landing: Boolean(masterHeadlights && (sw.landing || sw.takeoff)),
                    taxi: Boolean(masterHeadlights && (sw.taxi || sw.turnoff)),
                    nav: Boolean(sw.nav),
                    strobe: Boolean(sw.strobe),
                    beacon: Boolean(sw.beacon)
                };
            }
        } catch (e) {}

        return { landing: false, taxi: false, nav: false, strobe: false, beacon: false };
    }

    async function syncLights() {
        if (!window.geofs || !geofs.userRecord || !geofs.userRecord.id) return;

        try {
            await fetch(SERVER_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: String(geofs.userRecord.id),
                    lights: getMyLightState()
                })
            });

            const res = await fetch(SERVER_URL);
            if (res.ok) {
                remoteLightStates = await res.json();
            }
        } catch (err) {
            console.warn('[Lights Sync] Network hiccup:', err);
        }
    }

    setInterval(syncLights, 1500);

    function renderMultiplayerLights() {
        if (window.multiplayer && multiplayer.visibleUsers && window.geofs && geofs.api && window.Cesium) {
            const now = Date.now();
            const strobeFlash = (now % 1000) < 120;
            const beaconFlash = (now % 1400) < 180;

            for (const id in renderedLights) {
                if (!multiplayer.visibleUsers[id]) {
                    geofs.api.viewer.scene.primitives.remove(renderedLights[id]);
                    delete renderedLights[id];
                }
            }

            for (const id in multiplayer.visibleUsers) {
                const user = multiplayer.visibleUsers[id];
                const lights = remoteLightStates[id];
                const coord = user?.currentInterpolatedCoord || user?.referenceCoord;

                if (!user || !coord || coord.length < 3 || !lights) continue;

                if (!renderedLights[id]) {
                    renderedLights[id] = geofs.api.viewer.scene.primitives.add(
                        new Cesium.BillboardCollection()
                    );
                }

                const collection = renderedLights[id];
                collection.removeAll();

                const position = Cesium.Cartesian3.fromDegrees(coord[1], coord[0], coord[2]);
                const hpr = new Cesium.HeadingPitchRoll(
                    Cesium.Math.toRadians((coord[3] || 0) - 90),
                    Cesium.Math.toRadians(coord[4] || 0),
                    Cesium.Math.toRadians(coord[5] || 0)
                );
                const matrix = Cesium.Transforms.headingPitchRollToFixedFrame(position, hpr);

                const addLight = (forward, right, up, color, scale) => {
                    const worldPos = Cesium.Matrix4.multiplyByPoint(
                        matrix,
                        new Cesium.Cartesian3(forward, -right, up),
                        new Cesium.Cartesian3()
                    );
                    collection.add({
                        position: worldPos,
                        image: glowImage,
                        color: color,
                        scale: scale,
                        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0.0, 25000.0)
                    });
                };

                if (lights.landing) {
                    addLight(8, 0, -1, Cesium.Color.WHITE.withAlpha(0.95), 0.95);
                } else if (lights.taxi) {
                    addLight(8, 0, -1.5, Cesium.Color.LIGHTYELLOW.withAlpha(0.85), 0.65);
                }

                if (lights.nav) {
                    addLight(0, -12, 0, Cesium.Color.RED.withAlpha(0.95), 0.5);
                    addLight(0, 12, 0, Cesium.Color.LIME.withAlpha(0.95), 0.5);
                }

                if (lights.strobe && strobeFlash) {
                    addLight(-0.5, -12.2, 0, Cesium.Color.WHITE, 0.8);
                    addLight(-0.5, 12.2, 0, Cesium.Color.WHITE, 0.8);
                }

                if (lights.beacon && beaconFlash) {
                    addLight(0, 0, 2.2, Cesium.Color.RED, 0.7);
                }
            }
        }
        requestAnimationFrame(renderMultiplayerLights);
    }

    requestAnimationFrame(renderMultiplayerLights);
})();
