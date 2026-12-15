package main

import (
	"coffee-backend/internal/auth"
	"coffee-backend/internal/config"
	"coffee-backend/internal/middleware"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

func main() {
	config.InitDB()

	r := gin.Default()

	authGroup := r.Group("/auth")
	{
		authGroup.POST("/register", auth.Register)
		authGroup.POST("/login", auth.Login)
	}

	apiGroup := r.Group("/api")
	apiGroup.Use(middleware.JWTAuth())
	{
		apiGroup.GET("/me", func(c *gin.Context) {
			c.JSON(http.StatusOK, gin.H{
				"username": c.GetString("username"),
				"name":     c.GetString("name"),
				"role":     c.MustGet("role"),
			})
		})
	}

	if err := r.Run(":8080"); err != nil {
		log.Fatal("failed to start server: ", err)
	}
}
