/**
 * 全域錯誤處理中介層
 */
function errorHandler(err, req, res, next) {
  console.error('[Unhandled Error]', err);

  const statusCode = err.statusCode || err.status || 500;
  const message =
    err.type === 'entity.parse.failed'
      ? '請求內容不是有效的 JSON 格式'
      : err.message || '伺服器內部發生錯誤';

  res.status(statusCode).json({
    success: false,
    message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
}

module.exports = errorHandler;
