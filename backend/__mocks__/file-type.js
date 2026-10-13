module.exports = {
  fileTypeFromBuffer: jest.fn().mockResolvedValue({ mime: 'image/jpeg', ext: 'jpg' }),
  fileTypeFromStream: jest.fn().mockResolvedValue({ mime: 'image/jpeg', ext: 'jpg' }),
};
