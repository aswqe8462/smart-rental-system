const multer = require('multer');

// 使用記憶體暫存 (MemoryStorage) 以便直接上傳至 Supabase Storage
const storage = multer.memoryStorage();

// 驗證副檔名與 MIME 格式 (僅限 JPG 與 PNG)
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = ['image/jpeg', 'image/jpg', 'image/png'];
  if (allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    const error = new Error('圖片格式不符，僅允許 JPG 或 PNG 格式之檔案');
    error.statusCode = 400;
    cb(error, false);
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 限制檔案大小 <= 5 MB
  },
  fileFilter,
});

/**
 * 包裝 Multer 單檔上傳處理中介軟體，攔截格式或檔案上限錯誤並統一回傳 HTTP 400
 * @param {string} fieldName - 表單檔案欄位名稱 (例如 'meter_photo')
 */
function handleSingleUpload(fieldName) {
  const uploadMiddleware = upload.single(fieldName);
  return (req, res, next) => {
    uploadMiddleware(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            message: '上傳之照片檔案大小不可超過 5 MB',
          });
        }
        return res.status(err.statusCode || 400).json({
          success: false,
          message: err.message || '照片上傳失敗，請檢查檔案格式',
        });
      }
      next();
    });
  };
}

module.exports = {
  handleSingleUpload,
};
