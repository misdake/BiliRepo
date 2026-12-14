import {css, html, LitElement} from "lit";
import {customElement, property} from "lit/decorators.js";

@customElement('input-element')
export class InputElement extends LitElement {

    @property()
    placeholder: string = "";
    @property()
    buttonText: string = "确定";
    @property()
    input: string = "";
    @property()
    showClearButton: boolean = false;

    @property()
    checkInput: (input: string) => void;

    private onInput(input: string) {
        this.input = input;
    }
    private onKeyUp(e: KeyboardEvent) {
        if (e.key === "Enter") {
            e.preventDefault();
            this.trigger();
        }
    }

    private trigger() {
        if (this.checkInput) this.checkInput(this.input);
    }

    private clear() {
        this.input = "";
        this.trigger();
    }

    render() {

        return html`
            <div class="input-group">
                <div class="input-wrap ${this.showClearButton ? "has-clear" : ""}">
                    <input .value=${this.input || ""}
                        .placeholder=${this.placeholder || ""}
                        @input=${(e: Event) => this.onInput((e.target as HTMLInputElement).value)}
                        @keyup=${(e: KeyboardEvent) => this.onKeyUp(e)} />
                    ${this.showClearButton && (this.input || "").length > 0 ? html`
                        <button type="button" class="clear-inline" title="清空" aria-label="清空" @click=${() => this.clear()}>
                            <svg viewBox="0 0 16 16" aria-hidden="true">
                                <path d="M4.5 4.5l7 7M11.5 4.5l-7 7"></path>
                            </svg>
                        </button>
                    ` : html``}
                </div>
                <button class="primary" @click=${() => this.trigger()}>${this.buttonText}</button>
            </div>
        `;
    }

    static styles = css`
        :host {
            display: inline-block;
        }
        .input-group {
            display: flex;
            width: 100%;
            align-items: center;
            gap: 7px;
        }
        .input-wrap {
            position: relative;
            flex: 1 1 auto;
            min-width: 0;
            width: var(--input-width, 200px);
            display: flex;
            align-items: center;
        }
        input {
            box-sizing: border-box;
            width: 100%;
            height: var(--control-height, 38px);
            padding: 0 11px;
            border: 1px solid #d0d5dd;
            border-radius: 8px;
            background: #fff;
            color: #172033;
            font: inherit;
            outline: none;
        }
        .input-wrap.has-clear input {
            padding-right: 30px;
        }
        input:focus {
            border-color: #2563eb;
            box-shadow: 0 0 0 3px rgba(37, 99, 235, .12);
        }
        .clear-inline {
            position: absolute;
            right: 6px;
            top: 50%;
            transform: translateY(-50%);
            width: 22px;
            height: 22px;
            padding: 0;
            border: none;
            border-radius: 50%;
            background: transparent;
            color: #98a2b3;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            opacity: 0;
            pointer-events: none;
            transition: opacity .15s ease, background-color .15s ease, color .15s ease;
        }
        .input-wrap:hover .clear-inline,
        .clear-inline:focus-visible {
            opacity: 1;
            pointer-events: auto;
        }
        .clear-inline:hover {
            background: #eef2f6;
            color: #475467;
        }
        .clear-inline svg {
            width: 12px;
            height: 12px;
            stroke: currentColor;
            stroke-width: 1.8;
            stroke-linecap: round;
            fill: none;
        }
        button.primary {
            box-sizing: border-box;
            flex-shrink: 0;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            height: var(--control-height, 38px);
            padding: 0 13px;
            border: 1px solid #2563eb;
            border-radius: 8px;
            background: #2563eb;
            color: #fff;
            font: inherit;
            white-space: nowrap;
            cursor: pointer;
            transition: background-color .15s ease, border-color .15s ease;
        }
        button.primary:hover {
            background: #1d4ed8;
        }
    `;

}
