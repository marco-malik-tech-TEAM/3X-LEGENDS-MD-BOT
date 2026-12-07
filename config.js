module.exports = {
    WARN_COUNT: 3,
    AUTO_REACT: false,
    COMMAND_DELAY: 0,
    MAX_FILE_SIZE: 5 * 1024 * 1024 * 1024,   // 5 GB
    // Admin-panel uploads are streamed to disk (no RAM use), so GB-sized files work.
    // Override with env MAX_UPLOAD_GB (e.g. 3 or 5). Needs that much free disk / Railway volume space.
    MAX_UPLOAD_BYTES: Math.round((Number(process.env.MAX_UPLOAD_GB) || 5) * 1024 * 1024 * 1024),
    // .apk command: biggest file the bot will send as a WhatsApp document.
    // WhatsApp itself refuses documents above 2 GB, so this cannot be raised past 2000 MB;
    // anything bigger is sent as a direct download link instead.
    APK_MAX_BYTES: 2000 * 1024 * 1024,
    TEMP_DIR: './temp',
    SESSION_DIR: './sessions',
    DATA_DIR: './data',
};
