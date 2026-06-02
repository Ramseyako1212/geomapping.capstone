{{flutter_js}}
{{flutter_build_config}}

// No service worker on local/same-origin hosting — avoids stale cache blocking loads.
_flutter.loader.load({
  onEntrypointLoaded: async function (engineInitializer) {
    const runner = await engineInitializer.initializeEngine();
    await runner.runApp();
    if (typeof window.__hidePwaLoader === 'function') {
      requestAnimationFrame(function () {
        window.__hidePwaLoader();
        setTimeout(window.__hidePwaLoader, 300);
      });
    }
  },
});
