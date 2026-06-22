package com.pmtool.domain;

import jakarta.persistence.*;

@Entity
@Table(name = "task_tags")
public class TaskTag {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "task_id", nullable = false)
    private Integer taskId;

    @Column(nullable = false, length = 100)
    private String name;

    public TaskTag() {}
    public TaskTag(Integer taskId, String name) { this.taskId = taskId; this.name = name; }

    public Integer getId() { return id; }
    public Integer getTaskId() { return taskId; }
    public void setTaskId(Integer taskId) { this.taskId = taskId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
}
