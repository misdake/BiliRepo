import {css, html, LitElement} from "lit";
import {customElement, property} from "lit/decorators.js";
import {PartStage, VideoStatus} from "../../common/DownloadStatus";

const STAGE_LABELS: Partial<Record<PartStage, string>> = {
    downloading: "下载中",
    merging: "合并中",
    danmaku: "拉取弹幕",
    thumbnails: "生成缩略图",
};

@customElement('videodownload-element')
export class VideoDownloadElement extends LitElement {

    @property()
    video: VideoStatus;

    static styles = css`        
        :host { display: block; }
        .download-detail {
            display: grid;
            grid-template-columns: 176px minmax(0, 1fr);
            gap: 16px;
            padding: 14px;
        }
        .thumbContainer {
            width: 160px;
            height: 90px;
            position: relative;
            cursor: default;
        }
        
        .thumb {
            object-fit: cover;
            max-width: 160px;
            max-height: 90px;
            width: 100%;
            height: 100%;
        }
        
        .left {
            cursor: default;
            width: 160px;
        }
        .title {
            left: 0;
            top: 100px;
            width: 160px;
        }
        
        .right { 
            cursor: default;
            min-width: 0;
        }
        .part {
            margin-bottom: 6px;
        }
        .part-row {
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .part_state {
            flex-shrink: 0;
            display: inline-flex;
            width: 15px;
            white-space: nowrap;
            overflow: hidden;
        }
        .part_title {
            flex: 1;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .part_percent {
            flex-shrink: 0;
            display: inline-block;
            position: relative;
            text-align: right;
            white-space: nowrap;
            overflow: visible;
            font-size: 12px;
            color: #475467;
        }
        .part_percent:hover .part_size {
            visibility: visible;
            opacity: 1;
        }
        .part_size {
            display: inline-block;
            position: absolute;
            visibility: hidden;
            background: gray;
            color: white;
            top: -100%;
            right: 0;
            margin-top: -6px;
            padding: 2px 5px;
            border-radius: 4px;
            z-index: 1;
            opacity: 0;
            transition: opacity 0.3s;
        }
        .part_progress {
            display: block;
            width: calc(100% - 21px);
            margin-left: 21px;
            margin-top: 2px;
        }
    `;

    render() {
        const EMPTY_THUMB = "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs%3D";
        let title = this.video ? (this.video.title || "") : "";
        let pic = this.video ? (this.video.pic || EMPTY_THUMB) : EMPTY_THUMB;

        let parts = [];
        if (this.video && this.video.parts && this.video.parts.length) {
            if (this.video.parts) for (let part of this.video.parts) {
                let finish = part.done || part.failed;
                let icon = finish ? (part.done ? "☑" : "☒") : "☐";
                const stageLabel = part.stage ? STAGE_LABELS[part.stage] : undefined;
                const hasProgress = part.progress !== undefined && part.progress !== null;
                const isActive = !finish && (Boolean(stageLabel) || hasProgress);

                if (!isActive) {
                    parts.push(html`
                        <div class="part">
                            <div class="part-row">
                                <span class="part_state">${icon}</span>
                                <span class="part_title" title=${part.title}>${part.title}</span>
                            </div>
                        </div>
                    `);
                } else {
                    const statusText = stageLabel
                        ? (hasProgress ? `${stageLabel} ${part.progress}%` : `${stageLabel}…`)
                        : `${part.progress}%`;
                    const hasDetail = Boolean(part.quality || part.curr || part.total);
                    parts.push(html`
                        <div class="part">
                            <div class="part-row">
                                <span class="part_state">${icon}</span>
                                <span class="part_title" title=${part.title}>${part.title}</span>
                                <span class="part_percent">
                                    ${statusText}
                                    ${hasDetail ? html`<span class="part_size">${part.quality || ""} ${part.curr || "?"} / ${part.total || "?"}</span>` : ""}
                                </span>
                            </div>
                            ${hasProgress
                                ? html`<progress class="part_progress" max="100" value="${part.progress}"></progress>`
                                : html`<progress class="part_progress"></progress>`}
                        </div>
                    `);
                }
            }
        }

        let video = !this.video ? html`` : html`
            <div class="download-detail">
                <div class="left">
                    <div class="thumbContainer">
                        <img class="thumb" src="${pic}" alt="thumb"/>
                    </div>
                    <div class="title">${title}</div>
                </div>
                <div class="right">
                    ${parts}
                </div>
            </div>
        `;

        return html`
            ${video}
        `;
    }

}
