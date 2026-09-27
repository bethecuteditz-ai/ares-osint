Cesium.Ion.defaultAccessToken = '';

const viewer = new Cesium.Viewer('cesiumContainer', {
  baseLayerPicker: false,
  geocoder: false,
  homeButton: false,
  sceneModePicker: false,
  navigationHelpButton: false,
  animation: false,
  timeline: false,
  fullscreenButton: false,
  terrainProvider: new Cesium.EllipsoidTerrainProvider(),
  imageryProvider: false,
  showRenderLoopErrors: false, // stops Cesium's scary full-screen crash panel from a bad shader
});

viewer.imageryLayers.addImageryProvider(
  new Cesium.UrlTemplateImageryProvider({
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    credit: 'Esri, Maxar, Earthstar Geographics',
    maximumLevel: 19,
  })
);

viewer.scene.skyAtmosphere.show = true;
viewer.scene.skyBox.show = true;
viewer.scene.sun.show = true;
viewer.scene.globe.enableLighting = true;
viewer.scene.backgroundColor = Cesium.Color.BLACK;
viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#0a0a1a');
viewer.scene.globe.showGroundAtmosphere = true;
viewer.scene.fxaa = true;

viewer.camera.setView({
  destination: Cesium.Cartesian3.fromDegrees(20, 30, 22000000),
  orientation: { heading: 0, pitch: Cesium.Math.toRadians(-90), roll: 0 },
});

let autoRotate = true;
viewer.scene.postRender.addEventListener(() => {
  if (autoRotate) viewer.scene.camera.rotate(Cesium.Cartesian3.UNIT_Z, -0.00008);
});
viewer.scene.canvas.addEventListener('mousedown', () => { autoRotate = false; });
viewer.scene.canvas.addEventListener('touchstart', () => { autoRotate = false; });

document.querySelectorAll('.layer-toggle').forEach((el) => {
  el.addEventListener('click', () => {
    el.classList.toggle('active');
    document.dispatchEvent(new CustomEvent('ares:layer-toggle', {
      detail: { layer: el.dataset.layer, active: el.classList.contains('active') },
    }));
  });
});

export { viewer };