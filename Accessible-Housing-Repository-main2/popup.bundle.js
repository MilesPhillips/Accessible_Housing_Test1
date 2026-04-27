(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // popup.js
  var require_popup = __commonJS({
    "popup.js"() {
      var FIRESTORE_PROJECT_ID = "accessible-living-database";
      var FIRESTORE_DATABASE_ID = "accessible-living-test";
      var FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;
      var GEMINI_MODEL_ADDRESS = "gemini-2.5-flash";
      var GEMINI_API_URL_ADDRESS = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL_ADDRESS}:generateContent`;
      var GEMINI_MODEL_FORM = "gemini-2.5-flash";
      var GEMINI_API_URL_FORM = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL_FORM}:generateContent`;
      document.addEventListener("DOMContentLoaded", () => {
        initHousingReport();
        initFormScanner();
      });
      function toFirestoreValue(value) {
        if (value === null || value === void 0) return { nullValue: null };
        if (typeof value === "boolean") return { booleanValue: value };
        if (typeof value === "number")
          return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
        if (Array.isArray(value))
          return { arrayValue: { values: value.map(toFirestoreValue) } };
        if (typeof value === "object")
          return { mapValue: { fields: toFirestoreFields(value) } };
        return { stringValue: String(value) };
      }
      function toFirestoreFields(obj) {
        const fields = {};
        for (const [k, v] of Object.entries(obj)) {
          fields[k] = toFirestoreValue(v);
        }
        return fields;
      }
      function fromFirestoreValue(v) {
        if ("stringValue" in v) return v.stringValue;
        if ("booleanValue" in v) return v.booleanValue;
        if ("integerValue" in v) return Number(v.integerValue);
        if ("doubleValue" in v) return v.doubleValue;
        if ("nullValue" in v) return null;
        if ("timestampValue" in v) return v.timestampValue;
        if ("arrayValue" in v)
          return (v.arrayValue.values || []).map(fromFirestoreValue);
        if ("mapValue" in v) return fromFirestoreFields(v.mapValue.fields || {});
        return null;
      }
      function fromFirestoreFields(fields) {
        const obj = {};
        for (const [k, v] of Object.entries(fields)) {
          obj[k] = fromFirestoreValue(v);
        }
        return obj;
      }
      async function firestoreGet(docPath) {
        const resp = await fetch(`${FIRESTORE_BASE}/${docPath}`);
        if (resp.status === 404) return null;
        if (!resp.ok) {
          const err = await resp.json();
          throw new Error(err.error?.message || `HTTP ${resp.status}`);
        }
        const doc = await resp.json();
        return fromFirestoreFields(doc.fields || {});
      }
      async function firestoreSet(docPath, data) {
        const fields = toFirestoreFields(data);
        const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
        const resp = await fetch(`${FIRESTORE_BASE}/${docPath}?${mask}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fields })
        });
        if (!resp.ok) {
          const err = await resp.json();
          throw new Error(err.error?.message || `HTTP ${resp.status}`);
        }
      }
      function sanitizeFirestoreDocId(id) {
        if (!id) return "";
        return String(id).replace(/\//g, "_").slice(0, 700);
      }
      function normalizeAddressForFirestore(address) {
        if (!address) return "";
        let normalized = address.trim().toLowerCase();
        normalized = normalized.replace(/[.,]+/g, " ");
        normalized = normalized.replace(/\s+/g, " ");
        const replacements = [
          { from: /\bmt\.?\b/g, to: "mount" },
          { from: /\bmtn\.?\b/g, to: "mountain" },
          { from: /\bst\.?\b/g, to: "street" },
          { from: /\brd\.?\b/g, to: "road" },
          { from: /\bave\.?\b/g, to: "avenue" },
          { from: /\bblvd\.?\b/g, to: "boulevard" },
          { from: /\bdr\.?\b/g, to: "drive" },
          { from: /\bln\.?\b/g, to: "lane" },
          { from: /\bct\.?\b/g, to: "court" }
        ];
        for (const { from, to } of replacements) {
          normalized = normalized.replace(from, to);
        }
        return normalized.trim();
      }
      function normalizeApartmentForFirestore(apartment) {
        if (!apartment) return "";
        let s = String(apartment).trim().toLowerCase();
        s = s.replace(/^#+\s*/, "");
        s = s.replace(/\s+/g, " ");
        return s.trim();
      }
      function localNormalizeAddress(address) {
        if (!address) return "";
        let normalized = address.trim();
        normalized = normalized.replace(/\bst\b/gi, "Street");
        normalized = normalized.replace(/\bave\b/gi, "Avenue");
        normalized = normalized.replace(/\brd\b/gi, "Road");
        normalized = normalized.replace(/\bblvd\b/gi, "Boulevard");
        normalized = normalized.replace(/\bdr\b/gi, "Drive");
        normalized = normalized.replace(/\bln\b/gi, "Lane");
        normalized = normalized.replace(/\bapt\b/gi, "Apartment");
        normalized = normalized.replace(/\bunit\b/gi, "Unit");
        normalized = normalized.replace(/\s+/g, " ");
        normalized = normalized.toLowerCase().split(" ").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
        return normalized.trim();
      }
      function buildReportDocKey(address, apartmentRaw) {
        const addrNorm = normalizeAddressForFirestore(address);
        if (!addrNorm) return "";
        const aptNorm = normalizeApartmentForFirestore(apartmentRaw);
        if (!aptNorm) return sanitizeFirestoreDocId(addrNorm);
        return sanitizeFirestoreDocId(`${addrNorm}__apt__${aptNorm}`);
      }
      async function extractListingInfoFromPage() {
        return new Promise((resolve) => {
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            const [tab] = tabs;
            if (!tab || !tab.id) {
              resolve(null);
              return;
            }
            chrome.scripting.executeScript(
              {
                target: { tabId: tab.id },
                func: () => {
                  const result = {
                    address: "",
                    description: "",
                    url: window.location.href || ""
                  };
                  try {
                    const addressSelectors = [
                      "[itemprop='streetAddress']",
                      "[itemprop='address']",
                      "[data-testid='address']",
                      "h1[data-testid*='address']",
                      "h1[data-test='home-details-summary-address']"
                    ];
                    for (const sel of addressSelectors) {
                      const el = document.querySelector(sel);
                      if (el && el.textContent) {
                        result.address = el.textContent.trim();
                        break;
                      }
                    }
                    if (!result.address) {
                      const headers = Array.from(
                        document.querySelectorAll("h1, h2, h3")
                      );
                      const maybe = headers.find(
                        (h) => /\d{1,5}\s+.+\s+(st|street|ave|avenue|rd|road|dr|drive|ln|lane|blvd|boulevard|way|ct|court)/i.test(
                          h.textContent || ""
                        )
                      );
                      if (maybe) result.address = maybe.textContent.trim();
                    }
                    const aboutSelectors = [
                      "[data-testid*='about']",
                      "section[id*='about']",
                      "section[class*='about']",
                      "div[id*='about']",
                      "div[class*='about']"
                    ];
                    let aboutEl = null;
                    for (const sel of aboutSelectors) {
                      const el = document.querySelector(sel);
                      if (el && el.textContent && el.textContent.trim().length > 40) {
                        aboutEl = el;
                        break;
                      }
                    }
                    if (aboutEl) {
                      result.description = aboutEl.textContent.trim();
                    } else {
                      const metaDesc = document.querySelector("meta[property='og:description']") || document.querySelector("meta[name='description']");
                      if (metaDesc && metaDesc.content)
                        result.description = metaDesc.content.trim();
                    }
                    if (!result.description) {
                      const paragraphs = Array.from(
                        document.querySelectorAll("p, [data-testid*='description']")
                      );
                      const longPara = paragraphs.find(
                        (p) => (p.textContent || "").trim().length > 120
                      );
                      if (longPara) result.description = longPara.textContent.trim();
                    }
                  } catch (_) {
                  }
                  return result;
                }
              },
              (results) => {
                if (chrome.runtime.lastError || !results || !results.length) {
                  resolve(null);
                  return;
                }
                resolve(results[0].result || null);
              }
            );
          });
        });
      }
      function setHousingStatus(message, kind = "ok") {
        const el = document.getElementById("housing-status");
        if (!el) return;
        el.textContent = message;
        el.className = "status " + (kind || "");
      }
      function setHousingMeta(text) {
        const el = document.getElementById("housing-meta");
        if (!el) return;
        el.textContent = text || "";
      }
      function initHousingReport() {
        const addressInput = document.getElementById("address-input");
        const normalizedAddressDisplay = document.getElementById("normalized-address-display");
        document.getElementById("save-btn")?.addEventListener("click", handleHousingSave);
        document.getElementById("load-btn")?.addEventListener("click", handleHousingLoad);
        const updateNormalizedAddressDisplay = () => {
          const rawAddress = addressInput.value.trim();
          if (rawAddress) {
            const normalized = localNormalizeAddress(rawAddress);
            normalizedAddressDisplay.textContent = `Normalized: ${normalized}`;
            normalizedAddressDisplay.classList.remove("hidden");
          } else {
            normalizedAddressDisplay.textContent = "";
            normalizedAddressDisplay.classList.add("hidden");
          }
        };
        addressInput.addEventListener("input", updateNormalizedAddressDisplay);
        (async () => {
          try {
            const info = await extractListingInfoFromPage();
            if (info) {
              const descriptionInput = document.getElementById("description-input");
              if (addressInput && info.address) {
                addressInput.value = info.address;
                updateNormalizedAddressDisplay();
              }
              if (descriptionInput && info.description) descriptionInput.value = info.description;
              if (info.url) setHousingMeta(`From: ${info.url}`);
              setHousingStatus(
                info.address || info.description ? "Pre-filled from the current page. Edit before saving if needed." : "Could not auto-detect listing info. Enter it manually.",
                info.address || info.description ? "ok" : "error"
              );
            } else {
              setHousingStatus("Could not read the current page. You may need to reload it.", "error");
            }
          } catch (_) {
            setHousingStatus("Error while reading page content.", "error");
          }
        })();
      }
      async function handleHousingSave() {
        const addressInput = document.getElementById("address-input");
        const apartmentInput = document.getElementById("apartment-input");
        const descriptionInput = document.getElementById("description-input");
        if (!addressInput || !descriptionInput) return;
        const rawAddress = addressInput.value.trim();
        const apartment = apartmentInput ? apartmentInput.value.trim() : "";
        const description = descriptionInput.value.trim();
        const accessibilityFeatures = Array.from(
          document.querySelectorAll(".accessibility-checkbox:checked")
        ).map((cb) => cb.value);
        if (!rawAddress) {
          setHousingStatus("Please enter an address before saving.", "error");
          return;
        }
        const normalizedAddress = localNormalizeAddress(rawAddress);
        const key = buildReportDocKey(normalizedAddress, apartment);
        if (!key) {
          setHousingStatus("Address could not be normalized for saving.", "error");
          return;
        }
        const savedAt = (/* @__PURE__ */ new Date()).toISOString();
        const record = { address: rawAddress, normalizedAddress, apartment, description, accessibilityFeatures, url: "", savedAt };
        try {
          const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tabs[0] && tabs[0].url) record.url = tabs[0].url;
        } catch (_) {
        }
        try {
          await firestoreSet(`reports/${key}`, {
            ...record,
            key,
            updatedAt: (/* @__PURE__ */ new Date()).toISOString()
          });
          setHousingStatus("Report saved for this address.", "ok");
          setHousingMeta(`Saved to Firestore. Saved at ${new Date(savedAt).toLocaleString()}`);
        } catch (error) {
          setHousingStatus(`Error saving report: ${error.message}`, "error");
        }
      }
      function renderHousingRecord(record, displayDescription) {
        const addressInput = document.getElementById("address-input");
        const apartmentInput = document.getElementById("apartment-input");
        const descriptionInput = document.getElementById("description-input");
        const normalizedAddressDisplay = document.getElementById("normalized-address-display");
        if (!addressInput || !descriptionInput) return;
        addressInput.value = record.address || "";
        if (normalizedAddressDisplay) {
          normalizedAddressDisplay.textContent = record.normalizedAddress ? `Normalized: ${record.normalizedAddress}` : "";
          normalizedAddressDisplay.classList.toggle("hidden", !record.normalizedAddress);
        }
        if (apartmentInput) {
          apartmentInput.value = record.apartment != null ? String(record.apartment) : "";
        }
        descriptionInput.value = displayDescription !== void 0 ? displayDescription : record.description || "";
        document.querySelectorAll(".accessibility-checkbox").forEach((cb) => {
          cb.checked = Array.isArray(record.accessibilityFeatures) ? record.accessibilityFeatures.includes(cb.value) : false;
        });
        document.querySelectorAll("details.filter-dropdown").forEach((el) => {
          el.open = !!el.querySelector(".accessibility-checkbox:checked");
        });
        setHousingStatus("Existing report loaded for this address.", "ok");
        const parts = [];
        if (record.url) parts.push(`URL: ${record.url}`);
        if (record.savedAt) parts.push(`Saved: ${new Date(record.savedAt).toLocaleString()}`);
        setHousingMeta(parts.join("  \u2022  "));
      }
      async function handleHousingLoad() {
        const addressInput = document.getElementById("address-input");
        const apartmentInput = document.getElementById("apartment-input");
        if (!addressInput) return;
        const rawAddress = addressInput.value.trim();
        const apartment = apartmentInput ? apartmentInput.value.trim() : "";
        if (!rawAddress) {
          setHousingStatus("Enter an address to search for a report.", "error");
          return;
        }
        const normalizedAddress = localNormalizeAddress(rawAddress);
        const key = buildReportDocKey(normalizedAddress, apartment);
        if (!key) {
          setHousingStatus("Address could not be normalized for lookup.", "error");
          return;
        }
        try {
          const record = await firestoreGet(`reports/${key}`);
          if (!record) {
            setHousingStatus(
              apartment ? "No report found for this address and apartment." : "No report found for this address yet.",
              "error"
            );
            setHousingMeta("");
            return;
          }
          let descriptionToShow = record.description || "";
          try {
            const pageInfo = await extractListingInfoFromPage();
            const pageAbout = pageInfo?.description?.trim() || "";
            if (pageAbout && !(record.description || "").includes(pageAbout)) {
              descriptionToShow = record.description?.trim() ? record.description.trim() + "\n\n" + pageAbout : pageAbout;
            }
          } catch (_) {
          }
          renderHousingRecord(record, descriptionToShow);
        } catch (error) {
          setHousingStatus(`Error loading report: ${error.message}`, "error");
        }
      }
      var currentImageBase64 = null;
      var currentImageMime = null;
      var extractedFormFields = [];
      var formFileInput = document.getElementById("file-input");
      var formCameraInput = document.getElementById("camera-input");
      var formDropZone = document.getElementById("drop-zone");
      var formApiKeyInput = document.getElementById("form-api-key-input");
      var formPreviewThumb = document.getElementById("preview-thumb");
      var formProcessingStatus = document.getElementById("form-processing-status");
      var formFieldsContainer = document.getElementById("fields-container");
      var formErrorBanner = document.getElementById("error-banner");
      var formErrorMessage = document.getElementById("error-message");
      var formCopyConfirm = document.getElementById("form-copy-confirm");
      var formProcessingContent = document.getElementById("form-processing-content");
      var formReviewScreen = document.getElementById("form-review-screen");
      function initFormScanner() {
        chrome.storage.local.get(["geminiApiKeyForm"], (result) => {
          if (result.geminiApiKeyForm) {
            formApiKeyInput.value = result.geminiApiKeyForm;
          }
        });
        document.getElementById("btn-upload-file").addEventListener("click", () => formFileInput.click());
        formFileInput.addEventListener("change", (e) => handleFormFile(e.target.files[0]));
        document.getElementById("btn-camera").addEventListener("click", () => formCameraInput.click());
        formCameraInput.addEventListener("change", (e) => handleFormFile(e.target.files[0]));
        formDropZone.addEventListener("dragover", (e) => {
          e.preventDefault();
          formDropZone.classList.add("drag-over");
        });
        formDropZone.addEventListener("dragleave", () => formDropZone.classList.remove("drag-over"));
        formDropZone.addEventListener("drop", (e) => {
          e.preventDefault();
          formDropZone.classList.remove("drag-over");
          const file = e.dataTransfer.files[0];
          if (file) handleFormFile(file);
        });
        document.getElementById("btn-save-form-key").addEventListener("click", () => {
          const key = formApiKeyInput.value.trim();
          if (!key) return;
          chrome.storage.local.set({ geminiApiKeyForm: key }, () => {
            const btn = document.getElementById("btn-save-form-key");
            btn.textContent = "\u2713 Saved";
            setTimeout(() => btn.textContent = "Save", 1500);
          });
        });
        document.getElementById("btn-copy-form-text").addEventListener("click", () => {
          const text = extractedFormFields.map((f) => `${f.label}: ${f.value}`).join("\n");
          copyFormTextToClipboard(text);
        });
        document.getElementById("btn-copy-form-json").addEventListener("click", () => {
          const obj = {};
          extractedFormFields.forEach((f) => obj[f.label] = f.value);
          copyFormTextToClipboard(JSON.stringify(obj, null, 2));
        });
        formProcessingContent.classList.add("hidden");
        formReviewScreen.classList.add("hidden");
      }
      function copyFormTextToClipboard(text) {
        navigator.clipboard.writeText(text).then(() => {
          formCopyConfirm.classList.remove("hidden");
          setTimeout(() => formCopyConfirm.classList.add("hidden"), 2e3);
        });
      }
      function mapFormFieldsToHousingReport(extractedData) {
        const addressInput = document.getElementById("address-input");
        const apartmentInput = document.getElementById("apartment-input");
        const descriptionInput = document.getElementById("description-input");
        const normalizedAddressDisplay = document.getElementById("normalized-address-display");
        if (extractedData.address) {
          addressInput.value = extractedData.address;
          const normalized = localNormalizeAddress(extractedData.address);
          normalizedAddressDisplay.textContent = `Normalized: ${normalized}`;
          normalizedAddressDisplay.classList.remove("hidden");
        }
        if (extractedData.apartment) {
          apartmentInput.value = extractedData.apartment;
        }
        if (extractedData.description) {
          descriptionInput.value = extractedData.description;
        }
        if (extractedData.accessibilityFeatures) {
          document.querySelectorAll(".accessibility-checkbox").forEach((cb) => {
            const featureValue = cb.value;
            if (extractedData.accessibilityFeatures[featureValue] === true) {
              cb.checked = true;
              let parentDetails = cb.closest("details.filter-dropdown");
              if (parentDetails) {
                parentDetails.open = true;
              }
            } else {
              cb.checked = false;
            }
          });
        }
        formProcessingContent.classList.add("hidden");
        formReviewScreen.classList.add("hidden");
      }
      function handleFormFile(file) {
        if (!file || !file.type.startsWith("image/")) {
          alert("Please choose an image file.");
          return;
        }
        const apiKey = formApiKeyInput.value.trim();
        if (!apiKey) {
          alert("Please enter your Gemini API key first.");
          return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
          const dataUrl = e.target.result;
          formPreviewThumb.src = dataUrl;
          const [meta, b64] = dataUrl.split(",");
          currentImageBase64 = b64;
          currentImageMime = file.type;
          formProcessingContent.classList.remove("hidden");
          formReviewScreen.classList.add("hidden");
          formProcessingStatus.textContent = "Sending to Gemini AI";
          scanFormWithGemini(apiKey);
        };
        reader.readAsDataURL(file);
      }
      async function scanFormWithGemini(apiKey) {
        formProcessingStatus.textContent = "Sending image to Gemini AI\u2026";
        const exampleJson = {
          "address": "Extracted street address, city, state, zip",
          "apartment": "Extracted apartment or unit number (if any)",
          "description": "Any general notes or description found",
          "accessibilityFeatures": {
            "vi_wellLit": true,
            "vi_braille_commonAreas": true,
            "vi_braille_everywhere": true,
            "vi_colorContrastedElectrical": true,
            "vi_audibleApplianceIndicators": true,
            "mob_noStairs": true,
            "mob_minimalStairs": true,
            "mob_firstOrSingleFloor": true,
            "mob_elevator_1": true,
            "mob_elevator_2": true,
            "mob_elevator_3plus": true,
            "mob_wideDoorways36to42": true,
            "mob_stairLift": true,
            "mob_rollInShower": true,
            "mob_showerWithSeat": true,
            "mob_grabBars_kitchen": true,
            "mob_grabBars_stairways": true,
            "mob_grabBars_other": true,
            "mob_loweredCounters_kitchen": true,
            "mob_loweredCounters_bathroom": true,
            "mob_loweredCounters_other": true,
            "mob_rollUnderSinks_kitchen": true,
            "mob_rollUnderSinks_bathroom": true,
            "mob_rollUnderSinks_other": true,
            "mob_frontFacingApplianceControls": true,
            "mob_leverDoorHandles": true,
            "mob_lightSwitch_regular": true,
            "mob_lightSwitch_rocker": true,
            "mob_lightSwitch_automatic": true,
            "mob_lightSwitch_other": true,
            "hi_strobe_fireAlarms": true,
            "hi_strobe_smokeDetectors": true,
            "hi_strobe_doorbells": true,
            "hi_visualApplianceIndicators": true,
            "cog_easyToNavigate": true,
            "cog_dimmableLightingSoundproofing": true,
            "cog_stoveAutoShutoff": true,
            "oth_highPowerOutlets": true,
            "oth_dedicatedStorage": true,
            "oth_hardwoodOrLaminate": true
          },
          "issues": ["Any issues or uncertainties in extraction"]
        };
        const prompt = `You are an expert assistant for extracting housing accessibility information from images of forms or handwritten notes.

Examine this image of a form or notes. Your goal is to extract specific details relevant to a housing report.

Return ONLY valid JSON. No explanation. No markdown. No backticks.

JSON format:
${JSON.stringify(exampleJson, null, 2)}

Rules:
- For boolean accessibility features, set to \`true\` if explicitly mentioned or clearly implied as present. Set to \`false\` if explicitly mentioned as absent. If not mentioned or unclear, omit the field or set to \`false\`.
- Extract address, apartment, and description as accurately as possible.
- If a field is not found, omit it from the JSON or set its value to an empty string/false as appropriate.
- Handle both printed and handwritten text.`;
        const body = {
          contents: [
            {
              parts: [
                {
                  inline_data: {
                    mime_type: currentImageMime,
                    data: currentImageBase64
                  }
                },
                { text: prompt }
              ]
            }
          ]
        };
        try {
          formProcessingStatus.textContent = "Waiting for AI response\u2026";
          const response = await fetch(`${GEMINI_API_URL_FORM}?key=${apiKey}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
          });
          if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err?.error?.message || `API error: ${response.status}`);
          }
          formProcessingStatus.textContent = "Parsing results\u2026";
          const data = await response.json();
          const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
          const clean = rawText.replace(/```json|```/gi, "").trim();
          const parsed = JSON.parse(clean);
          mapFormFieldsToHousingReport(parsed);
        } catch (err) {
          console.error(err);
          formProcessingContent.classList.add("hidden");
          alert(`Scan failed: ${err.message}

Please check your API key and try again.`);
        }
      }
    }
  });
  require_popup();
})();
