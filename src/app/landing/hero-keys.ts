import {
    AmbientLight, Color, DirectionalLight, InstancedBufferAttribute, InstancedMesh, Matrix4,
    MeshLambertMaterial, OrthographicCamera, Scene, WebGLRenderer
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GridLayout } from './hero-grid';
import { advanceSpring, gridStrength } from './key-motion';

export function createKeys(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true, preserveDrawingBuffer: true });
    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2000);
    camera.position.set(0, -420, 1000);
    camera.lookAt(0, 0, 0);
    const tilt = camera.position.z / camera.position.length();
    const sun = new DirectionalLight(0xffffff, 1.62);
    sun.position.set(-300, 500, 700);
    scene.add(new AmbientLight(0xffffff, 1.9), sun);

    const material = new MeshLambertMaterial({ vertexColors: true, transparent: true });
    const matrix = new Matrix4();
    const color = new Color();
    let mesh: InstancedMesh | undefined;
    let colors: InstancedBufferAttribute;
    let keys: Array<{ x: number; y: number; opacity: number; exposure: number; height: number; speed: number }> = [];
    let frame = 0, last = 0;
    let pointer: { x: number; y: number } | undefined;

    function stop() {
        cancelAnimationFrame(frame);
        frame = last = 0;
        pointer = undefined;
    }

    function clearMesh() {
        if (!mesh) return;
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.dispose();
        mesh = undefined;
    }

    function layout({ width, height, ratio, cells, blue }: GridLayout) {
        stop();
        clearMesh();
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        camera.left = -width / 2;
        camera.right = width / 2;
        camera.top = height / 2;
        camera.bottom = -height / 2;
        camera.updateProjectionMatrix();

        const box = new RoundedBoxGeometry(18, 18, 18, 3, 4);
        box.deleteAttribute('uv');
        const geometry = mergeVertices(box);
        box.dispose();
        // Per-instance RGBA keeps the page gradient visible between and through the keys.
        colors = new InstancedBufferAttribute(new Float32Array(cells.length * 4), 4);
        geometry.setAttribute('color', colors);
        mesh = new InstancedMesh(geometry, material, cells.length);
        mesh.frustumCulled = false;
        color.set(blue);
        keys = cells.map(cell => ({ ...cell, height: 0, speed: 0 }));
        scene.add(mesh);
        renderRegion(0, 0, width, height);
    }

    // The preserved buffer also lets a hover redraw just the moving patch.
    // Include adjacent keys whose projected faces cross the scissor boundary.
    function renderRegion(left: number, top: number, right: number, bottom: number) {
        if (!mesh) return;
        let count = 0;
        for (const key of keys) {
            if (key.x < left - 10 || key.x > right + 10 || key.y < top - 12 || key.y > bottom + 26) continue;
            const z = Math.max(0, Math.min(34, key.height));
            const alpha = key.opacity + (1 - key.opacity) * z / 34;
            colors.setXYZW(count, color.r, color.g, color.b, alpha);
            // Undo the vertical foreshortening of the grid plane, leaving depth projected.
            matrix.makeTranslation(key.x - camera.right, (camera.top - key.y) / tilt, z);
            mesh.setMatrixAt(count++, matrix);
        }
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = colors.needsUpdate = true;
        renderer.setScissor(left, camera.top * 2 - bottom, right - left, bottom - top);
        renderer.setScissorTest(true);
        renderer.render(scene, camera);
        renderer.setScissorTest(false);
    }

    function animate(now: number) {
        frame = 0;
        if (!mesh) return;
        const dt = last ? Math.min((now - last) / 1000, .064) : 1 / 60;
        let moving = false;
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
        for (const key of keys) {
            const strength = pointer ? gridStrength(Math.hypot(pointer.x - key.x, pointer.y - key.y)) : 0;
            const target = 34 * strength * key.exposure;
            if (target === key.height && !key.speed) continue;
            if (advanceSpring(key, target, dt)) moving = true;
            left = Math.min(left, key.x - 12);
            right = Math.max(right, key.x + 12);
            top = Math.min(top, key.y - 28);
            bottom = Math.max(bottom, key.y + 14);
        }
        if (left < right) renderRegion(left, top, right, bottom);
        last = moving ? now : 0;
        if (moving) frame = requestAnimationFrame(animate);
    }

    return {
        layout, stop,
        point(position?: { x: number; y: number }) {
            if (!position && !pointer) return;
            pointer = position;
            if (!frame) frame = requestAnimationFrame(animate);
        },
        dispose() {
            stop();
            clearMesh();
            material.dispose();
            scene.clear();
            renderer.dispose();
            renderer.forceContextLoss();
        }
    };
}
