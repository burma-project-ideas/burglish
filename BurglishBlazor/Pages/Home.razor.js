import {
    gZ,
    gD,
    hV,
    gL,
    ND,
    Os,
    Ns,
    QF,
    NE,
    Ki,
    onFocus,
    NL,
    NB,
    Qp,
    N2,
    dismissSuggestions,
    editorTextAsUnicode,
    hasSuggestions,
    refreshSuggestionsFromText,
    restoreDocumentKeypress
} from "../js/burglish-engine.js";

let converter;

class BurglishConverter {
    #host;
    #suggestionListener;
    #observer;
    #cleanups = [];
    #boundElements = new WeakSet();

    constructor(host, textArea, suggestionListener) {
        this.#host = host;
        this.#suggestionListener = suggestionListener;
        gZ({ id: textArea.id, N_: true, self: true, KY: false, hq: true, rows: 10, Qe: 1, hc: 0 });
        restoreDocumentKeypress();
        this.#bindCharacterBoard();
        this.#bindTree();

        this.#observer = new MutationObserver(() => this.#bindTree());
        this.#observer.observe(this.#host, { childList: true, subtree: true });

        const initializedTextArea = this.#host.querySelector(`#${CSS.escape(textArea.id)}`);
        const controls = this.#host.querySelectorAll("input, select");
        if (!initializedTextArea?.hasAttribute("burglish") || controls.length < 7) {
            throw new Error("Burglish converter initialization failed.");
        }
    }

    #listen(element, type, handler) {
        element.addEventListener(type, handler);
        this.#cleanups.push(() => element.removeEventListener(type, handler));
    }

    #bindTree() {
        const textArea = this.#host.querySelector("textarea[burglish]");
        this.#bindTextArea(textArea);
        this.#host.querySelectorAll('input[type="checkbox"], input[type="radio"]').forEach(element => this.#bindCheckbox(element));
        this.#host.querySelectorAll("select").forEach(element => this.#bindSelect(element));
        this.#host.querySelectorAll('input[type="button"]').forEach(element => this.#bindButton(element));
        this.#host.querySelectorAll('[id^="wOtestarea"]').forEach(element => this.#bindSuggestion(element));
        this.#host.querySelectorAll("#Na span").forEach(element => this.#bindCharacter(element));
        this.#updateNumericSuggestionHint();
    }

    #claim(element) {
        if (!element || this.#boundElements.has(element)) {
            return false;
        }

        this.#boundElements.add(element);
        return true;
    }

    #bindTextArea(textArea) {
        if (!this.#claim(textArea)) {
            return;
        }

        ["onfocus", "onblur", "onmouseover", "onmouseup", "onkeyup", "onkeydown"].forEach(name => textArea.removeAttribute(name));
        let keyboardEdit = false;
        this.#listen(textArea, "focus", () => onFocus(textArea));
        this.#listen(textArea, "blur", () => {
            keyboardEdit = false;
            Ki(textArea);
        });
        this.#listen(textArea, "mouseover", () => NE(textArea));
        this.#listen(textArea, "mouseup", event => QF(event));
        this.#listen(textArea, "keyup", event => {
            keyboardEdit = false;
            QF(event);
            this.#normalizeTallAa(textArea);
        });
        this.#listen(textArea, "keydown", event => {
            keyboardEdit = false;
            if (event.isComposing || event.keyCode === 229) {
                return;
            }

            keyboardEdit = event.key.length === 1 || ["Backspace", "Delete", "Enter"].includes(event.key);
            if (this.#handleKey(event) === false) {
                event.preventDefault();
                keyboardEdit = false;
            }
        });
        this.#listen(textArea, "beforeinput", event => {
            if (keyboardEdit || event.isComposing || !event.cancelable) {
                return;
            }

            const key = this.#keyFromInput(event);
            if (key && this.#handleKey(key) === false) {
                event.preventDefault();
                this.#normalizeTallAa(textArea);
            } else {
                keyboardEdit = Boolean(key);
            }
        });
        this.#listen(textArea, "input", event => {
            if (!event.isComposing) {
                this.#normalizeTallAa(textArea);
                if (!keyboardEdit && ["insertText", "insertReplacementText", "deleteContentBackward"].includes(event.inputType)) {
                    refreshSuggestionsFromText(textArea);
                } else if (["insertFromPaste", "insertFromDrop", "deleteByCut", "historyUndo", "historyRedo"].includes(event.inputType)) {
                    dismissSuggestions(textArea);
                }
            }
            keyboardEdit = false;
        });
        this.#listen(textArea, "compositionend", () => {
            this.#normalizeTallAa(textArea);
            refreshSuggestionsFromText(textArea);
        });
    }

    #keyFromInput(event) {
        const key = event.data;
        if (event.inputType === "insertText" && key?.length === 1) {
            const keyCode = { " ": 32, ";": 186, ",": 188, ".": 190, "`": 192 }[key]
                ?? (/^[a-z0-9]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : 0);
            return { target: event.target, key, keyCode };
        }
        if (event.inputType === "deleteContentBackward") {
            return { target: event.target, key: "Backspace", keyCode: 8 };
        }
        if (event.inputType === "insertLineBreak" || event.inputType === "insertParagraph") {
            return { target: event.target, key: "Enter", keyCode: 13 };
        }
    }

    #handleKey(event) {
        const { target, key, ctrlKey, altKey, shiftKey, metaKey } = event;
        if ((key === "Tab" && shiftKey) || ((key === "Tab" || key === "Enter") && !hasSuggestions(target))) {
            dismissSuggestions(target);
            return;
        }
        if (this.#selectNumericSuggestionWithShift(event)) {
            return false;
        }

        const beforeEnter = key === "Enter" ? target.value : null;
        const handled = Ns(event) === false;
        if ((key === "F2" && !this.#host.querySelector("#chktestareaK6").checked) || key === "F8") {
            dismissSuggestions(target);
        }
        if (handled) {
            if (beforeEnter !== null && target.value !== beforeEnter) {
                this.#normalizeTallAa(target);
                this.#suggestionListener?.invokeMethodAsync("AcceptSuggestionAsync", editorTextAsUnicode(target))
                    .catch(error => console.error("myWord could not receive the accepted suggestion.", error));
            }
            return false;
        }
        if (key.length === 1 && !metaKey) {
            const charCode = key.charCodeAt(0);
            return NL({ target, keyCode: charCode, charCode, ctrlKey, altKey, shiftKey });
        }
    }

    #numericSuggestions() {
        const suggestions = [...this.#host.querySelectorAll('[id^="wOtestarea"]')];
        const firstSuggestion = suggestions[0]?.textContent?.trim() ?? "";

        return /^0\.\s+\d+(?:\s|$)/.test(firstSuggestion) ? suggestions : [];
    }

    #selectNumericSuggestionWithShift(event) {
        const digitMatch = event.code?.match(/^Digit([0-9])$/);
        if (!digitMatch || !event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
            return false;
        }

        const index = Number.parseInt(digitMatch[1], 10);
        if (!hasSuggestions(event.target) || !this.#numericSuggestions()[index]) {
            return false;
        }

        N2(index);
        NB();
        return true;
    }

    #updateNumericSuggestionHint() {
        const menu = this.#host.querySelector("#testareadrop");
        if (!menu) {
            return;
        }

        const existingHint = menu.querySelector(".numeric-suggestion-tip");
        if (this.#numericSuggestions().length === 0) {
            existingHint?.remove();
            return;
        }

        if (existingHint) {
            return;
        }

        const hint = document.createElement("div");
        hint.className = "numeric-suggestion-tip";
        hint.textContent = "ဂဏန်းသာရိုက်ထားပါက Shift + 0–9 နှင့်ရွေးပါ၊ သို့မဟုတ် ↑ ↓ ပြီး Enter နှိပ်ပါ။";
        const menuContent = menu.firstElementChild;
        menuContent?.insertBefore(hint, menuContent.querySelector(".gH"));
    }

    #normalizeTallAa(textArea) {
        const normalizedValue = textArea.value.replace(/(မ[ၠ-ၼႇႇွုူႈႉြႊ]?)ါ/g, "$1ာ");
        if (normalizedValue === textArea.value) {
            return;
        }

        const selectionStart = textArea.selectionStart;
        const selectionEnd = textArea.selectionEnd;
        textArea.value = normalizedValue;
        textArea.setSelectionRange(selectionStart, selectionEnd);
    }

    getUnicodeText() {
        return editorTextAsUnicode(this.#host.querySelector("textarea[burglish]"));
    }

    setUnicodeText(text) {
        const editor = this.#host.querySelector("textarea[burglish]");
        const font = this.#host.querySelector("#Nk");
        font.value = "Myanmar3";
        hV(font.value);
        dismissSuggestions(editor);
        editor.value = text;
        editor.setSelectionRange(0, 0);
        editor.focus();
    }

    #bindCheckbox(checkbox) {
        if (!this.#claim(checkbox)) {
            return;
        }

        checkbox.removeAttribute("onclick");
        checkbox.setAttribute("aria-label", checkbox.nextSibling.textContent.trim());
        const key = checkbox.id.replace(/^chktestarea/, "");
        const callback = key === "NW" ? "NM" : "undefined";
        this.#listen(checkbox, "click", () => {
            gD(checkbox, "testarea", key, callback);
            if (checkbox.type === "radio") {
                dismissSuggestions(this.#host.querySelector("textarea[burglish]"));
            }
        });
    }

    #bindSelect(select) {
        if (!this.#claim(select)) {
            return;
        }

        select.removeAttribute("onchange");
        select.setAttribute("aria-label", "Output font");
        this.#listen(select, "change", () => hV(select.value));
    }

    #bindButton(button) {
        if (!this.#claim(button)) {
            return;
        }

        button.removeAttribute("onclick");
        this.#listen(button, "click", () => {
            if (button.value === "Correct Syntax!") {
                gL();
                this.#normalizeTallAa(this.#host.querySelector("textarea[burglish]"));
                return;
            }

            ND();
        });
    }

    #bindSuggestion(suggestion) {
        if (!this.#claim(suggestion)) {
            return;
        }

        ["onmousedown", "onmouseup", "onmouseover", "onmouseout"].forEach(name => suggestion.removeAttribute(name));
        const index = Number.parseInt(suggestion.id.replace(/^wOtestarea/, ""), 10);
        this.#listen(suggestion, "mousedown", () => NB());
        this.#listen(suggestion, "mouseup", () => Qp());
        this.#listen(suggestion, "mouseenter", () => N2(index));
        this.#listen(suggestion, "mouseleave", () => suggestion.className = "off");
    }

    #bindCharacter(character) {
        if (!this.#claim(character)) {
            return;
        }

        const inlineHandler = character.getAttribute("onclick") ?? "";
        character.removeAttribute("onclick");
        const match = inlineHandler.match(/^Os\('(.*)'\);$/);
        const value = match?.[1] ?? character.textContent.replace(/[\-\s]+/g, "");
        this.#listen(character, "click", () => Os(value));
    }

    #bindCharacterBoard() {
        const board = this.#host.querySelector("#hQ");
        const handle = board.firstElementChild;
        board.classList.remove("dragme");
        handle.classList.add("character-board-handle");
        let x = 0;
        let y = 0;
        let drag;

        this.#listen(handle, "pointerdown", event => {
            if (!event.isPrimary || event.button !== 0) {
                return;
            }
            handle.setPointerCapture(event.pointerId);
            const bounds = board.getBoundingClientRect();
            drag = {
                x: event.clientX - x,
                y: event.clientY - y,
                minX: x - bounds.left,
                maxX: x + document.documentElement.clientWidth - bounds.right,
                minY: y - bounds.top,
                maxY: y + window.innerHeight - handle.getBoundingClientRect().bottom
            };
        });
        this.#listen(handle, "pointermove", event => {
            if (!drag || !handle.hasPointerCapture(event.pointerId)) {
                return;
            }
            x = Math.max(drag.minX, Math.min(drag.maxX, event.clientX - drag.x));
            y = Math.max(drag.minY, Math.min(drag.maxY, event.clientY - drag.y));
            board.style.translate = `${x}px ${y}px`;
        });
        this.#listen(handle, "lostpointercapture", () => { drag = undefined; });
    }

    dispose() {
        this.#observer?.disconnect();
        this.#cleanups.splice(0).forEach(cleanup => cleanup());
        restoreDocumentKeypress();
    }
}

export function initialize(host, textArea, suggestionListener) {
    converter?.dispose();
    converter = new BurglishConverter(host, textArea, suggestionListener);
}

export function dispose() {
    converter?.dispose();
    converter = undefined;
}

export function getUnicodeText() {
    return converter?.getUnicodeText() ?? "";
}

export function setUnicodeText(text) {
    converter?.setUnicodeText(text);
}
