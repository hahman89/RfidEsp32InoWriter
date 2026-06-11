/*
 * --------------------------------------------------------------------------------------------------------------------
 * Change UID of a UID-changeable (magic / Gen1a) MIFARE card.
 * ESP32 + RC522. Includes brownout workaround for weak/clone board regulators.
 * Example: UID 44 D3 D5 61  ->  #define NEW_UID {0x99, 0x31, 0xDF, 0x7B}
 * After uploading, open Serial Monitor (115200) then tap the tag.
 * --------------------------------------------------------------------------------------------------------------------
 * Pin connections (ESP32):
 *   MFRC522      ESP32      Function
 *   SDA (SS)     GPIO 5     SPI Slave Select
 *   SCK          GPIO 18    SPI Clock
 *   MOSI         GPIO 23    SPI Master Out Slave In
 *   MISO         GPIO 19    SPI Master In Slave Out
 *   RST          GPIO 21    Reset
 *   GND          GND        Ground
 *   3.3V         3.3V       Power
 * --------------------------------------------------------------------------------------------------------------------
 */

// Set your new UID here!
#define NEW_UID {0x99, 0x31, 0xDF, 0x7B}   // UID to be written

#include <SPI.h>
#include <MFRC522.h>

// Brownout workaround (clone boards with weak 3.3V regulators)
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"

// ESP32 pin mapping
#define RST_PIN   21  // Reset
#define SS_PIN    5   // SDA/SS

MFRC522 mfrc522(SS_PIN, RST_PIN);   // Create MFRC522 instance

void setup() {
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);  // disable brownout reset

  Serial.begin(115200);
  delay(1000);                       // let USB/rail settle before powering the reader

  SPI.begin();                       // Init SPI bus
  mfrc522.PCD_Init();                // Init MFRC522
  mfrc522.PCD_SetAntennaGain(mfrc522.RxGain_18dB);  // lowest gain = less current draw

  Serial.println(F("Warning: this example overwrites the UID of your UID changeable card, use with care!"));
}

void loop() {
  // Reset the loop if no new card present on the sensor/reader
  if ( ! mfrc522.PICC_IsNewCardPresent() || ! mfrc522.PICC_ReadCardSerial() ) {
    delay(50);
    return;
  }

  // Now a card is selected. The UID and SAK is in mfrc522.uid.
  Serial.print(F("Card UID:"));
  for (byte i = 0; i < mfrc522.uid.size; i++) {
    Serial.print(mfrc522.uid.uidByte[i] < 0x10 ? " 0" : " ");
    Serial.print(mfrc522.uid.uidByte[i], HEX);
  }
  Serial.println();

  // Set new UID
  byte newUid[] = NEW_UID;
  if ( mfrc522.MIFARE_SetUid(newUid, (byte)4, true) ) {
    Serial.print(F("Wrote new UID to card:"));
    for (int i = 0; i < 4; i++) {
      Serial.print(" ");
      if (newUid[i] < 0x10) Serial.print("0");
      Serial.print(newUid[i], HEX);
    }
    Serial.println();
  } else {
    Serial.println(F("Failed to write new UID. Is this a UID-changeable card?"));
  }

  // Halt PICC and re-select
  mfrc522.PICC_HaltA();
  if ( ! mfrc522.PICC_IsNewCardPresent() || ! mfrc522.PICC_ReadCardSerial() ) {
    return;
  }

  // Dump the new memory contents
  Serial.println(F("New UID and contents:"));
  mfrc522.PICC_DumpToSerial(&(mfrc522.uid));

  delay(2000);
}