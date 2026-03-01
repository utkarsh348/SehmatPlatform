___INFO___

{
  "type": "TAG",
  "id": "sehmat_interactive_experience",
  "version": 1,
  "securityGroups": [],
  "displayName": "Sehmat Interactive Experience",
  "brand": {
    "id": "sehmat",
    "displayName": "Sehmat",
    "thumbnail": ""
  },
  "description": "Embed an interactive Sehmat experience (game, quiz, simulation) on your page. Requires a Sehmat API key.",
  "containerContexts": [
    "WEB"
  ]
}


___TEMPLATE_PARAMETERS___

[
  {
    "type": "TEXT",
    "name": "apiKey",
    "displayName": "API Key",
    "simpleValueType": true,
    "valueValidators": [
      {
        "type": "NON_EMPTY"
      }
    ],
    "help": "Your Sehmat API key. Get this from your Sehmat dashboard or account manager."
  },
  {
    "type": "TEXT",
    "name": "experienceId",
    "displayName": "Experience ID",
    "simpleValueType": true,
    "valueValidators": [
      {
        "type": "NON_EMPTY"
      }
    ],
    "help": "The unique slug for this experience, e.g. \"acme-quiz-v2\". Your account manager will provide this."
  },
  {
    "type": "SELECT",
    "name": "position",
    "displayName": "Display Position",
    "macrosInSelect": false,
    "selectItems": [
      {
        "value": "",
        "displayValue": "Append to page (default)"
      },
      {
        "value": "modal",
        "displayValue": "Modal popup (centered overlay)"
      },
      {
        "value": "bottom-right",
        "displayValue": "Widget (fixed bottom-right corner)"
      }
    ],
    "simpleValueType": true,
    "help": "Where the experience appears on the page. For custom placement, use the CSS Selector field below."
  },
  {
    "type": "TEXT",
    "name": "customPosition",
    "displayName": "Custom CSS Selector (optional)",
    "simpleValueType": true,
    "help": "Advanced: Place the experience relative to a specific element. Examples: \"after:#hero\", \"before:.pricing\", \"replace:#quiz-container\". Overrides the Display Position above if set."
  },
  {
    "type": "TEXT",
    "name": "cdnUrl",
    "displayName": "CDN URL (optional)",
    "simpleValueType": true,
    "defaultValue": "https://cdn.sehmat.io",
    "help": "Only change this if you are self-hosting the Sehmat CDN."
  }
]


___SANDBOXED_JS_FOR_WEB_TEMPLATE___

// GTM Sandboxed JS — uses GTM-specific APIs, not regular browser APIs
const injectScript = require('injectScript');
const log = require('logToConsole');
const setInWindow = require('setInWindow');

// Determine position: custom selector takes priority over dropdown
const position = data.customPosition || data.position || '';

// Store config for the loader to pick up (the loader reads data-* attributes,
// but when injected via GTM we need to pass config through a global)
setInWindow('__sehmat_gtm_config', {
  key: data.apiKey,
  id: data.experienceId,
  position: position
}, true);

// Build the loader URL
const cdnBase = data.cdnUrl || 'https://cdn.sehmat.io';
const loaderUrl = cdnBase + '/loader.js';

// Inject the Sehmat loader script
injectScript(
  loaderUrl,
  function() {
    log('[Sehmat GTM] Loader script loaded successfully');
    data.gtmOnSuccess();
  },
  function() {
    log('[Sehmat GTM] Failed to load loader script from: ' + loaderUrl);
    data.gtmOnFailure();
  },
  loaderUrl  // cache key — prevents duplicate injection
);


___WEB_PERMISSIONS___

[
  {
    "instance": {
      "key": {
        "publicId": "inject_script",
        "vpiId": "1"
      },
      "param": [
        {
          "key": "urls",
          "value": {
            "type": 2,
            "listItem": [
              {
                "type": 1,
                "string": "https://cdn.sehmat.io/*"
              }
            ]
          }
        }
      ]
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "access_globals",
        "vpiId": "2"
      },
      "param": [
        {
          "key": "keys",
          "value": {
            "type": 2,
            "listItem": [
              {
                "type": 3,
                "mapKey": [
                  { "type": 1, "string": "key" },
                  { "type": 1, "string": "read" },
                  { "type": 1, "string": "write" },
                  { "type": 1, "string": "execute" }
                ],
                "mapValue": [
                  { "type": 1, "string": "__sehmat_gtm_config" },
                  { "type": 8, "boolean": true },
                  { "type": 8, "boolean": true },
                  { "type": 8, "boolean": false }
                ]
              }
            ]
          }
        }
      ]
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "logging",
        "vpiId": "3"
      },
      "param": [
        {
          "key": "environments",
          "value": {
            "type": 1,
            "string": "all"
          }
        }
      ]
    },
    "isRequired": true
  }
]
