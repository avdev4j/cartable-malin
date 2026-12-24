/* /docs/ opens the documentation in the language of the device, or the one the adult chose in the app. */
import { deviceLang } from "../js/i18n.js";

location.replace(deviceLang() === "en" ? "/docs/en" : "/docs/fr");
