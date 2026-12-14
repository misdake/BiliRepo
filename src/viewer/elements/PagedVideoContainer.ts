import {css, html, LitElement, type PropertyValues} from "lit";
import {customElement, property, state} from "lit/decorators.js";
import type { PlaylistDB, VideoDB } from '../../server/storage/dbTypes';
import "./VideoBlockElement";
import "./PlaylistPickerElement";
import {PagedContainer} from "./PagedContainer";
import {repeat} from "lit/directives/repeat.js";
import {ClientApis, showRequestError} from "../common/api/ClientApi";
import {mediaGridStyles} from "./MediaCardElement";
import {LatestRequest} from "../common/LatestRequest";

@customElement('video-grid-element')
export class VideoListElement extends LitElement {

    @property()
    videos: VideoDB[];

    @property()
    params: { key: string, value: number }[];

    render() {
        return html`
            <ul>
                ${repeat(this.videos, (video: VideoDB) => html`<videoblock-element .video=${video} .params=${this.params}></videoblock-element>`)}
            </ul>
        `;
    }

    static styles = mediaGridStyles;

}

@customElement('pagedvideo-container')
export class PagedVideoContainer extends PagedContainer<VideoDB> {

    @property()
    params: { key: string, value: number }[];

    @state()
    private allPlaylists: PlaylistDB[] = [];
    @state()
    private playlistsLoading: boolean = false;
    @state()
    private pickerOpen: boolean = false;

    private playlistGuard: LatestRequest = new LatestRequest();

    protected firstUpdated(_changedProperties: PropertyValues) {
        super.firstUpdated(_changedProperties);
        this.loadPlaylists();
    }

    override async loadPage(pageindex: number) {
        this.pickerOpen = false;
        return super.loadPage(pageindex);
    }

    private async loadPlaylists() {
        const token = this.playlistGuard.begin();
        this.playlistsLoading = true;
        try {
            const all = await ClientApis.ListAllPlaylists.fetch({});
            if (!this.playlistGuard.isCurrent(token)) return;
            this.allPlaylists = Array.isArray(all) ? all : [];
        } catch (error) {
            if (!this.playlistGuard.isCurrent(token)) return;
            showRequestError("加载播放列表", error);
        } finally {
            if (this.playlistGuard.isCurrent(token)) {
                this.playlistsLoading = false;
            }
        }
    }

    private openRandom() {
        ClientApis.GetVideoRandom.fetch({}).then(video => {
            window.open(`watch.html?aid=${video.aid}`, '_blank');
        }).catch(error => {
            showRequestError("打开随机视频", error);
        });
    }

    private togglePicker() {
        if (this.pickerOpen) {
            this.closePicker();
        } else {
            this.pickerOpen = true;
            this.loadPlaylists();
        }
    }

    private closePicker() {
        this.pickerOpen = false;
    }

    private getPagePlaylistMembership(videos: VideoDB[]) {
        const pageAids = videos.map(v => v.aid);
        const checkedIds = new Set<number>();
        const indeterminateIds = new Set<number>();
        if (pageAids.length === 0) {
            return {checkedIds, indeterminateIds};
        }
        for (const playlist of this.allPlaylists) {
            const existing = new Set(playlist.videosAid || []);
            let matchCount = 0;
            for (const aid of pageAids) {
                if (existing.has(aid)) matchCount++;
            }
            if (matchCount === pageAids.length) {
                checkedIds.add(playlist.pid);
            } else if (matchCount > 0) {
                indeterminateIds.add(playlist.pid);
            }
        }
        return {checkedIds, indeterminateIds};
    }

    private async togglePageInPlaylist(videos: VideoDB[], playlist: PlaylistDB, add: boolean) {
        const pageAids = videos.map(v => v.aid);
        if (pageAids.length === 0) return;
        const existing = new Set(playlist.videosAid || []);
        try {
            if (add) {
                const toAdd = pageAids.filter(aid => !existing.has(aid));
                if (toAdd.length === 0) return;
                const updated = await ClientApis.UpdatePlaylist.fetch(playlist.pid, {add: toAdd});
                this.allPlaylists = this.allPlaylists.map(p => p.pid === playlist.pid ? updated : p);
            } else {
                const toRemove = pageAids.filter(aid => existing.has(aid));
                if (toRemove.length === 0) return;
                const updated = await ClientApis.UpdatePlaylist.fetch(playlist.pid, {remove: toRemove});
                this.allPlaylists = this.allPlaylists.map(p => p.pid === playlist.pid ? updated : p);
            }
        } catch (error) {
            showRequestError(add ? "批量添加到播放列表" : "批量移出播放列表", error);
        }
    }

    private async createPlaylistWithPage(videos: VideoDB[], title: string) {
        const pageAids = videos.map(v => v.aid);
        try {
            const created = await ClientApis.AddPlaylist.fetch({}, {title, aids: pageAids});
            this.allPlaylists = [created, ...this.allPlaylists];
        } catch (error) {
            showRequestError("新建播放列表", error);
        }
    }

    constructor() {
        super();
        this.rightRenderer = list => {
            const {checkedIds, indeterminateIds} = this.getPagePlaylistMembership(list.result);
            return html`
                <div class="toolbar">
                    <div class="playlist-picker-anchor">
                        <button class=${this.pickerOpen ? "active" : ""}
                            ?disabled=${list.result.length === 0}
                            @click=${() => this.togglePicker()}>本页加入播放列表</button>
                        ${this.pickerOpen ? html`
                            <div class="picker-backdrop" @click=${() => this.closePicker()}></div>
                            <div class="picker-popover">
                                <playlistpicker-element
                                    .headerTitle=${`本页 ${list.result.length} 个视频加入列表`}
                                    .allPlaylists=${this.allPlaylists}
                                    .videoPlaylistIds=${checkedIds}
                                    .indeterminatePlaylistIds=${indeterminateIds}
                                    .loading=${this.playlistsLoading}
                                    .onToggle=${(playlist: PlaylistDB, add: boolean) => this.togglePageInPlaylist(list.result, playlist, add)}
                                    .onCreateAndAdd=${(title: string) => this.createPlaylistWithPage(list.result, title)}
                                    .onClose=${() => this.closePicker()}
                                ></playlistpicker-element>
                            </div>
                        ` : html``}
                    </div>
                    <button @click=${() => this.openRandom()}>随机视频</button>
                </div>
            `;
        };
        this.listRenderer = list => html`
            <video-grid-element .videos=${list.result} .params=${this.params}></video-grid-element>`;
    }

    static styles = css`
        ${PagedContainer.styles}
        .playlist-picker-anchor {
            position: relative;
        }
        .toolbar button.active {
            border-color: #2563eb;
            background: #eaf1ff;
            color: #2563eb;
        }
        .picker-backdrop {
            position: fixed;
            inset: 0;
            z-index: 40;
        }
        .picker-popover {
            position: absolute;
            top: calc(100% + 6px);
            right: 0;
            z-index: 50;
            width: 310px;
            height: 420px;
            max-height: 70vh;
            border: 1px solid var(--border, #dfe4ec);
            border-radius: 10px;
            overflow: hidden;
            background: var(--surface, #fff);
            box-shadow: 0 12px 32px rgba(16, 24, 40, .14);
        }
    `;

}
