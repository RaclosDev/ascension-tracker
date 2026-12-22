package com.ascension.controller;

import com.ascension.util.AppClock;
import com.ascension.dto.UserDataExportDTO;
import com.ascension.dto.UserDataRestoreSummaryDTO;
import com.ascension.service.UserDataExportService;
import com.ascension.service.UserDataRestoreService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;

@RestController
@RequestMapping("/api/user")
@RequiredArgsConstructor
public class UserDataExportController {

    private final UserDataExportService userDataExportService;
    private final UserDataRestoreService userDataRestoreService;
    private final org.springframework.beans.factory.ObjectProvider<com.ascension.service.ProgressPhotoService> photos;

    @GetMapping("/export")
    public ResponseEntity<UserDataExportDTO> exportUserData(@AuthenticationPrincipal Jwt jwt) {
        String email = com.ascension.util.SecurityUtils.extractEmail(jwt);
        if (email == null) {
            return ResponseEntity.status(401).build();
        }

        com.ascension.security.RecentSignIn.require(jwt);
        UserDataExportDTO exportDTO = userDataExportService.exportUserData(email);

        String dateStr = AppClock.today().format(DateTimeFormatter.ISO_LOCAL_DATE);
        String filename = "ascension-backup-" + dateStr + ".json";

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .contentType(MediaType.APPLICATION_JSON)
                .body(exportDTO);
    }

    /** The progress photos themselves, which the JSON only lists. */
    @GetMapping("/export/photos")
    public void exportPhotos(@AuthenticationPrincipal Jwt jwt, jakarta.servlet.http.HttpServletResponse response)
            throws java.io.IOException {
        String email = com.ascension.util.SecurityUtils.extractEmail(jwt);
        if (email == null) {
            response.setStatus(401);
            return;
        }
        com.ascension.security.RecentSignIn.require(jwt);
        response.setContentType("application/zip");
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"ascension-fotos-"
                + AppClock.today().format(DateTimeFormatter.ISO_LOCAL_DATE) + ".zip\"");
        photos.getObject().writeZip(email, response.getOutputStream());
    }

    @PostMapping("/restore")
    public ResponseEntity<UserDataRestoreSummaryDTO> restoreUserData(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam com.ascension.model.RestoreMode mode,
            @RequestParam(required = false, defaultValue = "false") boolean confirmEmpty,
            @Valid @RequestBody UserDataExportDTO backup) {
        String email = com.ascension.util.SecurityUtils.extractEmail(jwt);
        if (email == null) {
            return ResponseEntity.status(401).build();
        }

        com.ascension.security.RecentSignIn.require(jwt);
        UserDataRestoreSummaryDTO summary = userDataRestoreService.restoreUserData(email, mode, confirmEmpty, backup);
        return ResponseEntity.ok(summary);
    }
}
