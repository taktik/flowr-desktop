import { decodeIco, isIco } from 'icojs/browser'

import { Favicon } from '../models';
import { getPath } from '~/shared/utils/paths/renderer';
import { requestURL } from '../utils/network';
import { Datastore } from '../utils/datastore';
import { observable, makeObservable } from 'mobx';

const convertIcoToPng = async (icoData: Buffer) => {
  // A copy: a small Buffer is a view on a larger shared pool, so its .buffer holds other bytes too.
  const images = await decodeIco(new Uint8Array(icoData).buffer, 'image/png')
  return images[0]?.buffer
};

const readImage = (buffer: ArrayBuffer) => {
  return new Promise((resolve: (b: Buffer) => void) => {
    const reader = new FileReader();

    reader.onload = () => {
      resolve(Buffer.from(reader.result as any));
    };

    reader.readAsArrayBuffer(new Blob([buffer]));
  });
};

export class FaviconsStore {
  public db = new Datastore({
    filename: getPath('storage/favicons.db'),
    autoload: true,
  });

  @observable
  public favicons: { [key: string]: string } = {};

  public faviconsBuffers: { [key: string]: Buffer } = {};

  constructor() {
    makeObservable(this);
    this.load();
  }

  public getFavicons = (query: Favicon = {}): Promise<Favicon[]> => {
    return new Promise((resolve: (favicons: Favicon[]) => void, reject) => {
      this.db.find(query, (err: any, docs: Favicon[]) => {
        if (err) return reject(err);
        resolve(docs);
      });
    });
  };

  public addFavicon = async (url: string): Promise<string> => {
      if (this.favicons[url]) {
        return this.favicons[url]
      }

      const res = await requestURL(url);

      if (res.statusCode === 404) {
        throw new Error('404 favicon not found');
      }

      let data: Buffer = Buffer.from(res.data, 'binary');

      if (isIco(data)) {
        data = await readImage(await convertIcoToPng(data));
      }

      const str = `data:png;base64,${data.toString('base64')}`;

      this.db.insert({
        url,
        data: str,
      });

      this.favicons[url] = str;

      return str
  };

  public load(): void {
    this.db.find({}, (err: any, docs: Favicon[]) => {
      if (err) return console.warn(err);

      docs.forEach(favicon => {
        const { data } = favicon;

        if (this.favicons[favicon.url] === null) {
          this.favicons[favicon.url] = data;
        }
      });
    });
  }
}
