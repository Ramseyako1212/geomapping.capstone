/// Max size per photo upload (must match owner-web + backend docs).
const int maxPhotoUploadBytes = 25 * 1024 * 1024;
const String maxPhotoUploadLabel = '25 MB';

bool isPhotoWithinLimit(int byteLength) => byteLength <= maxPhotoUploadBytes;

String photoSizeErrorMessage() =>
    'Image is too large. Please choose a photo $maxPhotoUploadLabel or smaller.';
