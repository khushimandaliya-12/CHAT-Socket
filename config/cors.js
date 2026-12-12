// React app kaya URL thi API vapri shake (CORS). Express ane Socket.io banne aa j value vapre che.
//
// '*' = koi pan URL / koi pan port thi chale (dd-dream ma pan aam j che: cors() ane origin: "*").
// Port badlay (3000, 3001, 5173...) to pan .env badalvani ke restart karvani jarur nathi.
//
// Aa safe che karan ke login token cookie ma nahi, header ma (Authorization) jay che.
// Biji website pase tamaru token hotu j nathi, etle te tamara naam thi request kari na shake.
const allowedOrigins = '*';

module.exports = { allowedOrigins };
