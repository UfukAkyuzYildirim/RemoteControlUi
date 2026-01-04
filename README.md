# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Workspace notes (this repo)

This app is intended to be the mobile UI for the ESP8266 IR Gateway project under:

- `Esp32/ESP32-Projects/ESP8266_IRReciever`

### Using Expo Go (recommended for development)

1. Install **Expo Go** on your phone (Android/iOS)
2. Make sure your phone and this computer are on the same WiFi network
3. Run:

    ```bash
    npm run start
    ```

4. Scan the QR code from the Expo CLI output

### ESP8266 IR Gateway HTTP API (for later)

Default port: `8088`

Base URL examples:
- Setup AP mode: `http://192.168.4.1:8088`
- STA (normal) mode (mDNS): `http://ir-gateway.local:8088`

- `GET /status` -> device state (ip, STA/AP mode, learning, buffer_count)
- `POST /wifi/config` -> set WiFi credentials (JSON: `{ "ssid": "...", "pass": "..." }`) and restart
- `GET /ir/learn` -> start learning mode (30s timeout)
- `GET /ir/data` -> returns captured signals (then clears buffer + exits learning)
- `POST /ir/send` -> send IR
   - RAW: `{ "raw_data": [ ... ], "freq": 38 }`
   - Protocol: `{ "protocol_id": 3, "value": 123, "bits": 32 }`

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
