(function () {
  var link = document.createElement('a');
  link.href = '/download/WashQueue.apk?v=2.0.1';
  link.download = 'WashQueue-v2.0.1.apk';
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
})();
