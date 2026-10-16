import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CERTIFICATE_FONTS,
  fontFileName,
  fontFilePath,
} from './certificate-fonts';

/** The fonts certificates can use, for the designer to preview with. */
@ApiTags('Certificates')
@Controller('certificate-fonts')
export class CertificateFontsController {
  @Get()
  @ApiOperation({ summary: 'Fonts a certificate field can use' })
  list() {
    return CERTIFICATE_FONTS.map((f) => ({
      key: f.key,
      label: f.label,
      description: f.description,
      bold: f.bold,
      built_in: Boolean(f.builtIn),
      files: f.builtIn
        ? null
        : {
            regular: fontFileName(f.key, false),
            bold: fontFileName(f.key, true),
          },
    }));
  }

  @Get(':file')
  @ApiOperation({ summary: 'A font file (e.g. lora-700.ttf)' })
  file(@Param('file') file: string, @Res() res: Response) {
    const path = fontFilePath(file);
    if (!path) throw new NotFoundException('No such font');
    // Fonts never change under a name, and the designer runs on another origin.
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.type('font/ttf');
    res.sendFile(path);
  }
}
