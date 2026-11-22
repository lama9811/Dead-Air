# Dead Air

> When the towers fall, sound still travels.

Dead Air brings dial-up modem sound back so phones can pass emergency messages through the air when cell towers and Wi-Fi are down. Built on [ggwave](https://github.com/ggerganov/ggwave) (MIT).

## Status

Day-1 proof: send a short message (up to 140 bytes) from one device and receive it on another.

## Run it

```sh
npm install
npm run dev
```

The dev server prints an `https://<your-LAN-IP>:5173` URL. Open it on your laptop and your phone (same Wi-Fi). Accept the self-signed certificate warning, since phones only allow the microphone over https. Press **LISTEN** on one device and **SEND** on the other.

## Build

```sh
npm run build   # outputs dist/
```

## License

MIT
