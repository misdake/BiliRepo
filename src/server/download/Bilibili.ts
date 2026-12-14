import {BilibiliVideo, BilibiliVideoJson} from "../../common/types";
import {httpsdownload, httpsget} from "../network";
import {DanmakuProto} from "./DanmakuProto";
import {ChildProcess} from "child_process";

const fs = require('fs');
const parser = require("xml2js");

const spawn = require('child_process').spawn;

export const THUMBNAIL_MIN_DURATION = 60;

export class Danmaku {
    time: number;
    type: number;
    color: string;
    author: string;
    text: string;
}

export class Bilibili {
    static async getVideoInfoByAid_promise(aid: number) {
        return new Promise<BilibiliVideoJson>(async (resolve, reject) => {
            httpsget(`https://api.bilibili.com/x/web-interface/view?aid=${aid}`).then(content => {
                resolve(JSON.parse(content) as BilibiliVideoJson);
            }, () => {
                reject();
            });
        });
    }
    static async getVideoInfoByAid(aid: number) {
        let content = await httpsget(`https://api.bilibili.com/x/web-interface/view?aid=${aid}`);
        return JSON.parse(content).data as BilibiliVideo;
    }
    static async downloadThumb(folder: string, url: string) {
        url = url.replace("http://", "https://");
        await httpsdownload(url, `repo/${folder}/thumb.jpg`);
    }

    static async downloadMemberFace(mid: number, url: string) {
        if (!url) return undefined;

        url = url.replace(/^http:\/\//, "https://");
        const folder = "repo/member";
        const file = `${folder}/${mid}.jpg`;
        const temporary = `${file}.tmp`;

        fs.mkdirSync(folder, {recursive: true});
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary);

        try {
            await httpsdownload(url, temporary);
            if (!this.isImageFile(temporary)) {
                throw new Error(`invalid member face response: ${url}`);
            }
            fs.copyFileSync(temporary, file);
            fs.unlinkSync(temporary);
        } catch (error) {
            if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
            throw error;
        }

        return file.replace(/\\/g, "/");
    }

    private static isImageFile(file: string) {
        const header: Buffer = fs.readFileSync(file).slice(0, 12);
        const isJpeg = header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
        const isPng = header.length >= 8 && header.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        const isGif = header.length >= 6 && /^GIF8[79]a$/.test(header.slice(0, 6).toString("ascii"));
        const isWebp = header.length >= 12 && header.slice(0, 4).toString("ascii") === "RIFF" && header.slice(8, 12).toString("ascii") === "WEBP";
        return isJpeg || isPng || isGif || isWebp;
    }

    static async downloadDanmaku(aid: number, cid: number, page: number, isUpdate: boolean = false) {
        let folder = isUpdate ? `${aid}` : `${aid}_download`;

        //read existing danmaku
        let list: Danmaku[] = [];
        let map = new Map<string, Danmaku>();
        if (fs.existsSync(`repo/${folder}/p${page}.xml`)) {
            let array = this.readDanmaku(folder, page);
            list = array;
            for (let d of array) {
                map.set(d.time + d.text, d);
            }
        }

        //protobuf api (dm/view + wbi seg.so) returns more danmaku than the xml api, fallback to xml api on failure
        try {
            let xml = await DanmakuProto.fetchXml(aid, cid);
            fs.writeFileSync(`repo/${folder}/p${page}.xml`, xml);
        } catch (e) {
            console.warn('protobuf danmaku failed, fallback to xml api', e);
            await httpsdownload(`https://comment.bilibili.com/${cid}.xml`, `repo/${folder}/p${page}.xml`);
        }
        let array = this.readDanmaku(folder, page);

        for (let d of array) {
            if (!map.has(d.time + d.text)) {
                list.push(d);
            }
        }

        let content = {
            code: 0,
            data: list,
        };

        fs.writeFileSync(`repo/${folder}/p${page}.json`, JSON.stringify(content));
    }

    private static readDanmaku(folder: string, page: number) {
        let content = fs.readFileSync(`repo/${folder}/p${page}.xml`, 'utf8');

        let array: Danmaku[] = [];
        parser.parseString(content, function (err: Error, result: any) {
            let all = result.i.d;
            if (!all) return;
            for (let item of all) {
                let attrs = item.$.p;
                let text = item._;
                let split = attrs.split(",");

                let type = 0; //right
                if (split[1] === "5") type = 1; //top
                if (split[1] === "4") type = 2; //bottom

                let color = parseInt(split[3]);
                let hex = '#' + ('000000' + color.toString(16).toUpperCase()).slice(-6);

                let d = {
                    time: parseFloat(split[0]),
                    type: type,
                    color: hex,
                    author: split[6],
                    text: text
                };

                array.push(d);
            }
        });
        return array;
    }

    private static parseFfmpegProgress(chunk: string, duration: number, onProgress?: (percent: number) => void) {
        if (!onProgress || !Number.isFinite(duration) || duration <= 0) return;
        const matches = chunk.match(/(?:out_time_us|out_time_ms)=(\d+)/g);
        if (!matches || matches.length === 0) return;
        const last = matches[matches.length - 1];
        const m = last.match(/=(\d+)$/);
        const us = m ? parseInt(m[1], 10) : NaN;
        if (!Number.isFinite(us) || us < 0) return;
        const percent = Math.min(99, Math.max(0, Math.round((us / (duration * 1_000_000)) * 1000) / 10));
        onProgress(percent);
    }

    private static probeVideoDuration(inputPath: string): Promise<number> {
        return new Promise((resolve) => {
            const proc = spawn('downloader/ffmpeg', ['-hide_banner', '-i', inputPath]);
            let stderr = '';
            proc.stderr.on('data', (data: any) => {
                stderr += `${data}`;
            });
            proc.on('error', () => resolve(0));
            proc.on('close', () => {
                const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
                if (!match) {
                    resolve(0);
                    return;
                }
                const seconds = parseInt(match[1], 10) * 3600 + parseInt(match[2], 10) * 60 + parseFloat(match[3]);
                resolve(Number.isFinite(seconds) ? seconds : 0);
            });
        });
    }

    static async generateThumbnails(
        folder: string,
        page: number,
        duration: number,
        onProgress?: (percent: number) => void,
        onBindCancel?: (cancel: () => void) => void
    ): Promise<boolean> {
        if (!Number.isFinite(duration) || duration <= THUMBNAIL_MIN_DURATION) {
            return false;
        }
        const inputPath = `repo/${folder}/p${page}.mp4`;
        const outputPath = `repo/${folder}/p${page}_thumb.jpg`;
        if (!fs.existsSync(inputPath)) {
            return false;
        }

        let cancelled = false;
        const activeProcs = new Set<ChildProcess>();
        const cancel = () => {
            cancelled = true;
            for (const p of activeProcs) {
                try { p.kill(); } catch {}
            }
        };
        if (onBindCancel) onBindCancel(cancel);

        const spawnFfmpeg = (params: string[], onStdout?: (chunk: string) => void) =>
            new Promise<{ ok: boolean }>((resolve) => {
                if (cancelled) {
                    resolve({ ok: false });
                    return;
                }
                const proc = spawn('downloader/ffmpeg', params);
                activeProcs.add(proc);
                let stderr = '';

                proc.stdout.on('data', (data: any) => {
                    if (onStdout) onStdout(`${data}`);
                });
                proc.stderr.on('data', (data: any) => {
                    stderr += `${data}`;
                });
                proc.on('error', (err: Error) => {
                    activeProcs.delete(proc);
                    console.warn('ffmpeg thumb spawn error:', err);
                    resolve({ ok: false });
                });
                proc.on('close', (code: number, signal: NodeJS.Signals | null) => {
                    activeProcs.delete(proc);
                    const ok = code === 0 && !signal && !cancelled;
                    if (!ok && !cancelled && stderr.trim()) {
                        console.log(`ffmpeg thumb stderr: ${stderr.trim()}`);
                    }
                    resolve({ ok });
                });
            });

        const probed = await this.probeVideoDuration(inputPath);
        if (cancelled) return false;
        const actualDuration = probed > 0 ? probed : duration;
        if (actualDuration <= THUMBNAIL_MIN_DURATION) {
            return false;
        }

        const runSequential = async () => {
            const fps = (100 / actualDuration).toFixed(6);
            const params = [
                '-y', '-nostdin', '-hide_banner', '-loglevel', 'error',
                '-i', inputPath,
                '-vf', `fps=${fps},scale=160:-1,tile=100x1`,
                '-frames:v', '1',
                '-q:v', '5',
                '-progress', 'pipe:1',
                outputPath
            ];
            console.log("run: ffmpeg " + params.join(' '));
            const res = await spawnFfmpeg(params, chunk => this.parseFfmpegProgress(chunk, actualDuration, onProgress));
            return res.ok && fs.existsSync(outputPath);
        };

        const runBatchedSeek = async () => {
            const BATCH_COUNT = 10;
            const PER_BATCH = 10;
            const CONCURRENCY = 4;
            const maxT = Math.max(0, actualDuration - 0.5);
            const stripPaths = Array.from({ length: BATCH_COUNT }, (_, b) => `repo/${folder}/p${page}_thumb_tmp_${b}.png`);

            let nextBatch = 0;
            let completed = 0;
            let failed = false;

            const worker = async () => {
                while (!cancelled && !failed) {
                    const b = nextBatch++;
                    if (b >= BATCH_COUNT) return;
                    const stripPath = stripPaths[b];
                    const args = ['-y', '-nostdin', '-hide_banner', '-loglevel', 'error'];
                    const filters: string[] = [];
                    let concatIn = '';

                    for (let j = 0; j < PER_BATCH; j++) {
                        const idx = b * PER_BATCH + j;
                        const ts = Math.min(maxT, ((idx + 0.5) / 100) * actualDuration);
                        args.push('-noaccurate_seek', '-ss', ts.toFixed(3), '-i', inputPath);
                        filters.push(`[${j}:v]trim=end_frame=1,setpts=PTS-STARTPTS,scale=160:-1[v${j}]`);
                        concatIn += `[v${j}]`;
                    }

                    const fc = `${filters.join(';')};${concatIn}concat=n=${PER_BATCH}:v=1:a=0,tile=${PER_BATCH}x1[out]`;
                    args.push('-filter_complex', fc, '-map', '[out]', '-frames:v', '1', stripPath);

                    const res = await spawnFfmpeg(args);
                    if (!res.ok || !fs.existsSync(stripPath)) {
                        failed = true;
                        return;
                    }
                    completed++;
                    if (onProgress && !cancelled) {
                        onProgress(Math.round((completed / BATCH_COUNT) * 95));
                    }
                }
            };

            try {
                console.log(`run: ffmpeg batched thumbnail generation (${BATCH_COUNT}x${PER_BATCH}, concurrency=${CONCURRENCY}) for ${inputPath}`);
                await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
                if (cancelled || failed) {
                    return false;
                }

                const stitchArgs = ['-y', '-nostdin', '-hide_banner', '-loglevel', 'error'];
                let stitchIn = '';
                for (let b = 0; b < BATCH_COUNT; b++) {
                    stitchArgs.push('-i', stripPaths[b]);
                    stitchIn += `[${b}:v]`;
                }
                stitchArgs.push(
                    '-filter_complex', `${stitchIn}concat=n=${BATCH_COUNT}:v=1:a=0,tile=${BATCH_COUNT}x1[out]`,
                    '-map', '[out]', '-frames:v', '1', '-q:v', '5', outputPath
                );

                const stitchRes = await spawnFfmpeg(stitchArgs);
                return stitchRes.ok && fs.existsSync(outputPath);
            } finally {
                for (const stripPath of stripPaths) {
                    if (fs.existsSync(stripPath)) {
                        try { fs.unlinkSync(stripPath); } catch {}
                    }
                }
            }
        };

        let ok = false;
        if (actualDuration > 300) {
            ok = await runBatchedSeek();
            if (!ok && !cancelled) {
                if (fs.existsSync(outputPath)) {
                    try { fs.unlinkSync(outputPath); } catch {}
                }
                ok = await runSequential();
            }
        } else {
            ok = await runSequential();
        }

        if (cancelled) {
            if (fs.existsSync(outputPath)) {
                try { fs.unlinkSync(outputPath); } catch {}
            }
            return false;
        }

        if (ok && fs.existsSync(outputPath)) {
            if (onProgress) onProgress(100);
            return true;
        }
        return false;
    }

    static async downloadVideo(
        aid: number,
        page = 1,
        onoutput?: (lines: string[]) => void,
        onbind?: (proc: ChildProcess) => void,
        onStage?: (stage: "downloading" | "merging") => void,
        onConvertProgress?: (percent: number) => void,
        duration?: number
    ) {
        return new Promise((resolve, reject) => {
            let params = ['-c', 'downloader/cookies.txt', '-m', '-n', '4', '-O', `p${page}`, '-o', `./repo/${aid}_download`];

            // skips part params to avoid unexpected "collection" parts
            if (page !== 1) {
                params.push('-p', '-start', `${page}`, '-end', `${page}`);
            }
            params.push(`av${aid}`);

            console.log("run: lux " + params.join(' '));
            const proc = spawn('downloader/lux', params);

            if (onbind) onbind(proc);

            let lineCount = 0;
            proc.stdout.on('data', (data: any) => {
                let lines = `${data}`.split(/\r?\n/);
                if (onStage) {
                    for (let line of lines) {
                        if (/\bmerging\b/i.test(line)) {
                            onStage("merging");
                            break;
                        }
                    }
                }
                if (onoutput) onoutput(lines);
                for (let line of lines) {
                    if (line.indexOf("/") < 0) {
                        console.log("stdout:", line);
                    } else {
                        if (lineCount % 20 === 0) {
                            console.log("stdout:", line);
                        }
                        lineCount++;
                    }
                }
                // console.log(`stdout: ${data}`);
            });
            proc.stderr.on('data', (data: any) => {
                let lines = `${data}`.split(/\r?\n/);
                if (onStage) {
                    for (let line of lines) {
                        if (/\bmerging\b/i.test(line)) {
                            onStage("merging");
                            break;
                        }
                    }
                }
                if (onoutput) onoutput(lines);
                for (let line of lines) {
                    if (line.indexOf("/") < 0) {
                        console.log("stderrc:", line);
                    } else {
                        if (lineCount % 20 === 0) {
                            console.log("stderr:", line);
                        }
                        lineCount++;
                    }
                }
                // console.log(`stderr: ${data}`);
            });

            proc.on('close', (code: number) => {
                //TODO save out/err output to file if error occured
                console.log(`child process exited with code ${code}`);

                if (fs.existsSync(`repo/${aid}_download/p${page}.mp4`)) {
                    resolve(code);
                } else if (fs.existsSync(`repo/${aid}_download/p${page}.flv`)) {
                    console.log('下载文件为mp4，需转换为flv');
                    if (onStage) onStage("merging");
                    //如果是flv就转换成mp4，成功后删除源文件，如果失败就返回失败 ffmpeg.exe -i p1.flv -acodec copy -vcodec copy p1.mp4
                    this.convertFlvToMp4(aid, page, duration, onConvertProgress, onbind).then(() => {
                        if (fs.existsSync(`repo/${aid}_download/p${page}.mp4`)) {
                            fs.unlinkSync(`repo/${aid}_download/p${page}.flv`);
                            resolve(code);
                        } else {
                            console.log('未找到文件');
                            resolve(-1);
                        }
                    });
                } else {
                    console.log('未找到文件');
                    resolve(-1);
                }
            });

        });
    }

    static async convertFlvToMp4(
        aid: number,
        page: number,
        duration?: number,
        onProgress?: (percent: number) => void,
        onbind?: (proc: ChildProcess) => void
    ) {
        return new Promise((resolve, reject) => {
            let params = [
                '-y', '-nostdin', '-hide_banner', '-loglevel', 'error',
                '-i', `repo/${aid}_download/p${page}.flv`,
                '-acodec', 'copy', '-vcodec', 'copy',
                '-progress', 'pipe:1',
                `repo/${aid}_download/p${page}.mp4`
            ];
            console.log("run: ffmpeg " + params.join(' '));
            const proc = spawn('downloader/ffmpeg', params);
            if (onbind) onbind(proc);

            proc.stdout.on('data', (data: any) => {
                this.parseFfmpegProgress(`${data}`, duration || 0, onProgress);
            });
            proc.stderr.on('data', (data: any) => {
                console.log(`stderr: ${data}`);
            });

            proc.on('close', (code: number) => {
                console.log(`child process exited with code ${code}`);
                resolve(code);
            });
        });
    }
}
