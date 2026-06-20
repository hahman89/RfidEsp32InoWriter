# RFID Writer

Web interface for writing UIDs to MIFARE magic cards using an ESP32 + RC522 reader.

## Requirements

- Windows 10/11
- [Node.js LTS](https://nodejs.org)
- Arduino CLI (see setup below)

## One-time Setup

### 1. Install Arduino CLI

```
winget install ArduinoSA.CLI
```

Restart your terminal after installation.

### 2. Install the ESP32 board core

```
arduino-cli core update-index
arduino-cli core install esp32:esp32
```

### 3. Install the MFRC522 library

```
arduino-cli lib install MFRC522
```

### 4. Install Node.js dependencies

```
npm install
```

## Running

```
node server.js
```

Then open **http://localhost:3000** in your browser.

Or run one of the scripts:

Windows: WindowsStartRfidWriter.bat
Mac: MacStartRfidWriter.sh

This will run the node server and open the interface at once.

## Usage

1. Plug in the ESP32 via USB
2. Select the COM port and click **Refresh** if it doesn't appear
3. Enter an 8-character hex UID (e.g. `5A6F2244`) — this maps to `{0x5A, 0x6F, 0x22, 0x44}`
4. Click **Upload to Device**
5. If you see `Connecting...` in the output, press the **BOOT** button on the ESP32
6. Once the serial monitor opens, tap your RFID card to write the UID
7. Click **Stop Monitor** when done

UIDs can be saved with a name for quick reuse.

## Hardware

ESP32 + RC522 wiring:

| RC522 Pin | ESP32 Pin |
|-----------|-----------|
| SDA (SS)  | GPIO 5    |
| SCK       | GPIO 18   |
| MOSI      | GPIO 23   |
| MISO      | GPIO 19   |
| RST       | GPIO 21   |
| GND       | GND       |
| 3.3V      | 3.3V      |
