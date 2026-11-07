(function () {
  var link = document.createElement('a');
  link.href = '/download/WashQueue.apk';
  link.download = 'WashQueue.apk';
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
})();
